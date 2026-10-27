package com.serenity.forum.resource;

import com.serenity.forum.access.AuditService;
import com.serenity.forum.category.Category;
import com.serenity.forum.category.CategoryRepository;
import com.serenity.forum.common.BadRequestException;
import com.serenity.forum.common.ForbiddenException;
import com.serenity.forum.common.NotFoundException;
import com.serenity.forum.common.PageResponse;
import com.serenity.forum.common.Pagination;
import com.serenity.forum.user.ForumUser;
import com.serenity.forum.user.MemberCardDto;
import com.serenity.forum.user.UserMapper;
import com.serenity.forum.user.UserRepository;
import java.net.URI;
import java.util.Locale;
import java.util.Map;
import org.springframework.data.domain.Page;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Business rules for the per-forum lightweight wiki. */
@Service
public class ForumResourceService {

    private final ForumResourceRepository resourceRepository;
    private final CategoryRepository categoryRepository;
    private final UserRepository userRepository;
    private final ForumResourceRefs resourceRefs;
    private final UserMapper userMapper;
    private final AuditService audit;

    public ForumResourceService(ForumResourceRepository resourceRepository, CategoryRepository categoryRepository,
            UserRepository userRepository, ForumResourceRefs resourceRefs, UserMapper userMapper,
            AuditService audit) {
        this.audit = audit;
        this.resourceRepository = resourceRepository;
        this.categoryRepository = categoryRepository;
        this.userRepository = userRepository;
        this.resourceRefs = resourceRefs;
        this.userMapper = userMapper;
    }

    /** Lists the visible resource pages of one board in staff order. */
    @Transactional(readOnly = true)
    public PageResponse<ForumResourceDto> list(String categorySlug, int page, int size) {
        requireCategory(categorySlug);
        Page<ForumResource> resources = resourceRepository
                .findVisibleByCategorySlug(categorySlug, Pagination.limited(page, size));
        // The author cards of the whole page from one settings read.
        Map<Long, MemberCardDto> authors = userMapper.toCards(
                resources.getContent().stream().map(ForumResource::getAuthor).toList());
        return PageResponse.from(resources.map(resource -> toDto(resource, authors.get(resource.getAuthor().getId()))));
    }

    /** Reads one resource only when it belongs to the board in the URL. */
    @Transactional(readOnly = true)
    public ForumResourceDto get(String categorySlug, String ref) {
        Category category = requireCategory(categorySlug);
        ForumResource resource = requireResource(ref);
        requireSameCategory(resource, category);
        return toDto(resource);
    }

    /** Publishes a page after the current pages of the board. */
    @Transactional
    public ForumResourceDto create(String categorySlug, String username, CreateForumResourceRequest request) {
        Category category = requireCategory(categorySlug);
        ForumUser author = requireStaff(username);
        ForumResource resource = new ForumResource();
        resource.setCategory(category);
        resource.setAuthor(author);
        resource.setPosition(resourceRepository.maxPositionByCategoryId(category.getId()) + 1);
        apply(resource, request.title(), request.summary(), request.body(), request.externalUrl());
        resourceRepository.save(resource);
        audit.record(author.getUsername(), "resource_published", describe(resource));
        return toDto(resource);
    }

    /** Edits a page without moving it to another board. */
    @Transactional
    public ForumResourceDto update(String categorySlug, String ref, String username,
            UpdateForumResourceRequest request) {
        Category category = requireCategory(categorySlug);
        ForumUser editor = requireStaff(username);
        ForumResource resource = requireResource(ref);
        requireSameCategory(resource, category);
        apply(resource, request.title(), request.summary(), request.body(), request.externalUrl());
        audit.record(editor.getUsername(), "resource_updated", describe(resource));
        return toDto(resource);
    }

    /** Soft-deletes a page while retaining its audit history. */
    @Transactional
    public void delete(String categorySlug, String ref, String username) {
        Category category = requireCategory(categorySlug);
        ForumUser actor = requireStaff(username);
        ForumResource resource = requireResource(ref);
        requireSameCategory(resource, category);
        resource.markDeleted(actor.getId());
        audit.record(actor.getUsername(), "resource_deleted", describe(resource));
    }

    /** What the security trail keeps of a resource change (S-108): reference, board and title. */
    private String describe(ForumResource resource) {
        return "Recurso " + resource.getPublicKey() + " en " + resource.getCategory().getSlug()
                + " «" + resource.getTitle() + "»";
    }

    private Category requireCategory(String slug) {
        return categoryRepository.findBySlug(slug)
                .orElseThrow(() -> new NotFoundException("Foro", slug));
    }

    private ForumResource requireResource(String ref) {
        return resourceRepository.findById(resourceRefs.idOf(ref))
                .orElseThrow(() -> new NotFoundException("El recurso no existe."));
    }

    private static void requireSameCategory(ForumResource resource, Category category) {
        if (!resource.getCategory().getId().equals(category.getId())) {
            throw new NotFoundException("El recurso no existe.");
        }
    }

    private ForumUser requireStaff(String username) {
        if (username == null || username.isBlank()) {
            throw new ForbiddenException("Debes iniciar sesión para gestionar los recursos.");
        }
        ForumUser user = userRepository.findByUsername(username)
                .orElseThrow(() -> new ForbiddenException("No tienes permiso para gestionar los recursos."));
        if (!user.isStaff()) {
            throw new ForbiddenException("Solo el equipo puede gestionar los recursos.");
        }
        return user;
    }

    private static void apply(ForumResource resource, String title, String summary, String body, String externalUrl) {
        resource.setTitle(title.trim());
        resource.setSummary(summary.trim());
        resource.setBody(body.trim());
        resource.setExternalUrl(normalizeUrl(externalUrl));
    }

    private static String normalizeUrl(String value) {
        if (value == null || value.isBlank()) {
            return null;
        }
        String url = value.trim();
        String lower = url.toLowerCase(Locale.ROOT);
        if (!lower.startsWith("https://") && !lower.startsWith("http://")) {
            throw new BadRequestException("El enlace del recurso debe empezar por http:// o https://.");
        }
        try {
            URI parsed = URI.create(url);
            if (parsed.getHost() == null) {
                throw new IllegalArgumentException("host");
            }
        } catch (IllegalArgumentException exception) {
            throw new BadRequestException("El enlace del recurso no es válido.");
        }
        return url;
    }

    private ForumResourceDto toDto(ForumResource resource) {
        return toDto(resource, userMapper.toCard(resource.getAuthor()));
    }

    private ForumResourceDto toDto(ForumResource resource, MemberCardDto author) {
        Category category = resource.getCategory();
        return new ForumResourceDto(resource.getPublicKey(), category.getSlug(), category.getName(),
                resource.getTitle(), resource.getSummary(), resource.getBody(), resource.getExternalUrl(), author,
                resource.getCreatedAt(), resource.getUpdatedAt());
    }
}

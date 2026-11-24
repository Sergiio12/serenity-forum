package com.serenity.forum.ignore;

import com.serenity.forum.common.BadRequestException;
import com.serenity.forum.common.ConflictException;
import com.serenity.forum.common.NotFoundException;
import com.serenity.forum.user.ForumUser;
import com.serenity.forum.user.MemberCardDto;
import com.serenity.forum.user.UserFollowRepository;
import com.serenity.forum.user.UserMapper;
import com.serenity.forum.user.UserRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Set;

/**
 * Ignore use cases: ignore, unignore and resolve what a viewer ignores.
 * The service works with entities and usernames so neither the user nor the
 * post packages need to depend on it the other way around.
 */
@Service
public class IgnoreService {

    private final UserIgnoreRepository ignores;
    private final UserRepository users;
    private final UserMapper userMapper;
    private final UserFollowRepository follows;

    /**
     * Ceiling of ignored members per account (S-112): the list is read on
     * every page the member renders and travels whole in the export, and
     * nobody needs to shut out more people than a small town.
     */
    static final int MAX_IGNORED_MEMBERS = 500;

    public IgnoreService(UserIgnoreRepository ignores, UserRepository users, UserMapper userMapper,
            UserFollowRepository follows) {
        this.follows = follows;
        this.ignores = ignores;
        this.users = users;
        this.userMapper = userMapper;
    }

    /**
     * Makes one member ignore another. Self-ignores are not allowed, the
     * staff cannot be ignored and the staff cannot ignore anyone: the team
     * must see the whole community to moderate it. Ignoring twice is a
     * conflict.
     */
    @Transactional
    public void ignore(ForumUser ignorer, String targetUsername) {
        if (ignorer.isStaff()) {
            throw new BadRequestException(
                    "El equipo del foro no ignora a miembros: su deber es ver y moderar toda la comunidad.");
        }
        ForumUser target = requireTarget(ignorer, targetUsername);
        if (ignores.existsByIgnorerIdAndIgnoredId(ignorer.getId(), target.getId())) {
            throw new ConflictException("Ya estás ignorando a {0}.", target.getUsername());
        }
        if (ignores.countByIgnorerId(ignorer.getId()) >= MAX_IGNORED_MEMBERS) {
            throw new BadRequestException(
                    "Ya ignoras a {0} miembros, el máximo. Deja de ignorar a alguien antes de añadir a otra persona.",
                    MAX_IGNORED_MEMBERS);
        }
        UserIgnore relationship = new UserIgnore();
        relationship.setIgnorer(ignorer);
        relationship.setIgnored(target);
        ignores.save(relationship);
        // The door closes behind them too: an existing follow of the ignored
        // member on the ignorer goes, as a new one would be refused (S-88).
        follows.deleteByFollowerIdAndFollowedId(target.getId(), ignorer.getId());
    }

    /**
     * Stops ignoring a member; unknown relationships fail with a 404.
     */
    @Transactional
    public void unignore(ForumUser ignorer, String targetUsername) {
        ForumUser target = requireTarget(ignorer, targetUsername);
        UserIgnore relationship = ignores.findByIgnorerIdAndIgnoredId(ignorer.getId(), target.getId())
                .orElseThrow(() -> new NotFoundException("Miembro ignorado", targetUsername));
        ignores.delete(relationship);
    }

    /**
     * The members the given viewer ignores, newest first.
     */
    @Transactional(readOnly = true)
    public List<MemberCardDto> ignoredBy(ForumUser ignorer) {
        return ignores.findByIgnorerId(ignorer.getId()).stream()
                .map(relationship -> userMapper.toCard(relationship.getIgnored()))
                .toList();
    }

    /**
     * Whether the given viewer ignores the target member.
     */
    @Transactional(readOnly = true)
    public boolean isIgnoring(Long viewerId, Long targetId) {
        return ignores.existsByIgnorerIdAndIgnoredId(viewerId, targetId);
    }

    /**
     * Whether the viewer, already identified by the request, ignores the
     * member behind a username: one lookup instead of two.
     */
    @Transactional(readOnly = true)
    public boolean isIgnoring(Long viewerId, String targetUsername) {
        Long targetId = users.findByUsername(targetUsername).map(ForumUser::getId).orElse(null);
        return viewerId != null && targetId != null && ignores.existsByIgnorerIdAndIgnoredId(viewerId, targetId);
    }

    /**
     * Whether the member behind a username ignores the target member,
     * resolving both internally so callers do not need the repository.
     */
    @Transactional(readOnly = true)
    public boolean isIgnoring(String viewerUsername, String targetUsername) {
        Long viewerId = users.findByUsername(viewerUsername).map(ForumUser::getId).orElse(null);
        Long targetId = users.findByUsername(targetUsername).map(ForumUser::getId).orElse(null);
        return viewerId != null && targetId != null && ignores.existsByIgnorerIdAndIgnoredId(viewerId, targetId);
    }

    /**
     * The ids a viewer ignores, used to flag messages while rendering.
     */
    @Transactional(readOnly = true)
    public Set<Long> ignoredIdsOf(Long viewerId) {
        return Set.copyOf(ignores.findIgnoredIds(viewerId));
    }

    private ForumUser requireTarget(ForumUser ignorer, String targetUsername) {
        ForumUser target = users.findByUsername(targetUsername)
                .orElseThrow(() -> new NotFoundException("Usuario", targetUsername));
        if (target.getId().equals(ignorer.getId())) {
            throw new BadRequestException("No puedes ignorarte a ti mismo.");
        }
        if (target.isStaff()) {
            throw new BadRequestException("El equipo del foro no puede ser ignorado.");
        }
        return target;
    }
}

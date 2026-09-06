package com.serenity.forum.auth;

import com.serenity.forum.common.ConflictException;
import com.serenity.forum.common.BadRequestException;
import com.serenity.forum.common.NotFoundException;
import com.serenity.forum.user.ForumUser;
import com.serenity.forum.user.Role;
import com.serenity.forum.user.SelfDto;
import com.serenity.forum.user.UserMapper;
import com.serenity.forum.siteconfig.SiteConfigService;
import com.serenity.forum.user.UserRepository;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;

/**
 * Handles account registration, login and current-user lookups.
 */
@Service
public class AuthService {

    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final JwtService jwtService;
    private final UserMapper userMapper;
    private final SiteConfigService siteConfig;

    public AuthService(UserRepository userRepository, PasswordEncoder passwordEncoder, JwtService jwtService,
            UserMapper userMapper, SiteConfigService siteConfig) {
        this.userRepository = userRepository;
        this.passwordEncoder = passwordEncoder;
        this.jwtService = jwtService;
        this.userMapper = userMapper;
        this.siteConfig = siteConfig;
    }

    /**
     * Creates a new member account and returns its session token.
     */
    @Transactional
    public AuthResponse register(RegisterRequest request) {
        if (!siteConfig.registrationOpen()) {
            throw new BadRequestException("El registro está cerrado temporalmente. Vuelve a intentarlo más tarde.");
        }
        if (userRepository.existsByUsernameIgnoreCase(request.username())) {
            throw new ConflictException("Ese nombre de usuario ya está en uso.");
        }
        if (userRepository.existsByEmailIgnoreCase(request.email())) {
            throw new ConflictException("Ese correo electrónico ya está registrado.");
        }
        ForumUser user = new ForumUser();
        user.setUsername(request.username());
        user.setEmail(request.email());
        user.setPasswordHash(passwordEncoder.encode(request.password()));
        user.setRole(Role.MEMBER);
        user.setCreatedAt(Instant.now());
        user.setLastSeenAt(Instant.now());
        ForumUser saved = userRepository.save(user);
        return new AuthResponse(jwtService.generateToken(saved.getUsername(), saved.getRole().name()),
                userMapper.toSelf(saved));
    }

    /**
     * Verifies the credentials and returns a session token.
     */
    @Transactional
    public AuthResponse login(LoginRequest request) {
        ForumUser user = userRepository
                .findByUsernameIgnoreCaseOrEmailIgnoreCase(request.identifier(), request.identifier())
                .orElseThrow(() -> new BadCredentialsException("Credenciales incorrectas."));
        if (!passwordEncoder.matches(request.password(), user.getPasswordHash()) || user.isDeleted()) {
            throw new BadCredentialsException("Credenciales incorrectas.");
        }
        user.setLastSeenAt(Instant.now());
        return new AuthResponse(jwtService.generateToken(user.getUsername(), user.getRole().name()),
                userMapper.toSelf(user));
    }

    /**
     * Loads the representation of the currently authenticated member.
     */
    @Transactional
    public SelfDto currentUser(String username) {
        ForumUser user = requireUser(username);
        user.setLastSeenAt(Instant.now());
        return userMapper.toSelf(user);
    }

    /**
     * Changes the password of the logged-in member after verifying the
     * current one.
     */
    @Transactional
    public void changePassword(String username, ChangePasswordRequest request) {
        ForumUser user = requireUser(username);
        if (!passwordEncoder.matches(request.currentPassword(), user.getPasswordHash())) {
            throw new BadRequestException("La contraseña actual no es correcta.");
        }
        user.setPasswordHash(passwordEncoder.encode(request.newPassword()));
        userRepository.save(user);
    }

    /**
     * Loads a member entity by username or fails with a 404.
     */
    @Transactional(readOnly = true)
    public ForumUser requireUser(String username) {
        return userRepository.findByUsername(username)
                .orElseThrow(() -> new NotFoundException("Usuario", username));
    }
}

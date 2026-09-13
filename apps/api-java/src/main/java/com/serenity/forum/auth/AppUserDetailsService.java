package com.serenity.forum.auth;

import com.serenity.forum.user.UserRepository;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.core.userdetails.UsernameNotFoundException;
import org.springframework.stereotype.Service;

import java.util.List;

/**
 * Adapts {@link com.serenity.forum.user.ForumUser} entities to Spring Security's
 * {@link UserDetails} contract.
 *
 * <p>The principal carries the database identifier, not just the username: the
 * audit trail of ADR 0006 stamps who wrote each row and reads the actor from here,
 * so the identifier has to travel inside the security context instead of being
 * looked up again on every write.</p>
 */
@Service
public class AppUserDetailsService implements UserDetailsService {

    private final UserRepository userRepository;

    public AppUserDetailsService(UserRepository userRepository) {
        this.userRepository = userRepository;
    }

    @Override
    public UserDetails loadUserByUsername(String username) throws UsernameNotFoundException {
        return userRepository.findByUsername(username)
                .map(user -> (UserDetails) new AuthenticatedMember(user.getId(), user.getUsername(),
                        user.getPasswordHash(),
                        List.of(new SimpleGrantedAuthority("ROLE_" + user.getRole().name()))))
                .orElseThrow(() -> new UsernameNotFoundException("Usuario no encontrado: " + username));
    }
}

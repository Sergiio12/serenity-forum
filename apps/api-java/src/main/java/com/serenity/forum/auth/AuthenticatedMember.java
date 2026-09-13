package com.serenity.forum.auth;

import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.userdetails.UserDetails;

import java.util.Collection;
import java.util.List;

/**
 * The authenticated member as Spring Security sees it: the username, the
 * authorities of the role and —unlike the generic {@code User}— the database
 * identifier.
 *
 * <p>The identifier travels inside the security context so that the audit trail
 * ({@link com.serenity.forum.audit.MemberAuditor} and the Envers revision
 * listener) can stamp who wrote a row without querying the database again: the
 * request already loaded the member to authenticate it.</p>
 */
public final class AuthenticatedMember implements UserDetails {

    private final Long id;
    private final String username;
    private final String passwordHash;
    private final List<GrantedAuthority> authorities;

    public AuthenticatedMember(Long id, String username, String passwordHash,
            List<GrantedAuthority> authorities) {
        this.id = id;
        this.username = username;
        this.passwordHash = passwordHash;
        this.authorities = List.copyOf(authorities);
    }

    /** Database identifier of the member, used as the actor of the audit trail. */
    public Long getId() {
        return id;
    }

    @Override
    public Collection<GrantedAuthority> getAuthorities() {
        return authorities;
    }

    @Override
    public String getPassword() {
        return passwordHash;
    }

    @Override
    public String getUsername() {
        return username;
    }

    @Override
    public boolean isAccountNonExpired() {
        return true;
    }

    @Override
    public boolean isAccountNonLocked() {
        return true;
    }

    @Override
    public boolean isCredentialsNonExpired() {
        return true;
    }

    @Override
    public boolean isEnabled() {
        return true;
    }
}

package com.serenity.forum.moderation;

import com.serenity.forum.access.AuditService;
import com.serenity.forum.user.ForumUser;
import com.serenity.forum.user.UserLoginIp;
import com.serenity.forum.user.UserLoginIpRepository;
import com.serenity.forum.user.UserRepository;
import com.serenity.forum.user.MemberCardDto;
import com.serenity.forum.user.UserMapper;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * Administrator-only investigation: accounts that may be operated by the
 * same person as the requested member. The result rides on confidential
 * sign-in data, so the role boundary sits at ADMIN, one step above the
 * regular moderation console; the tooling never shows raw addresses, only
 * a shared-access hint, and every lookup is written to the audit trail.
 */
@RestController
@RequestMapping("/api/moderation/related")
public class RelatedAccountsController {

    private final UserRepository users;
    private final UserMapper userMapper;
    private final AuditService audit;
    private final UserLoginIpRepository loginIps;

    public RelatedAccountsController(UserRepository users, UserMapper userMapper, AuditService audit,
            UserLoginIpRepository loginIps) {
        this.users = users;
        this.userMapper = userMapper;
        this.audit = audit;
        this.loginIps = loginIps;
    }

    /**
     * Possibly related accounts for the member, newest first. Public access to
     * this endpoint is denied by the private-mode filter; the role check
     * below is the real security boundary.
     */
    @GetMapping("/{username}")
    @PreAuthorize("hasRole('ADMIN')")
    public List<RelatedAccountDto> related(@PathVariable String username,
            @AuthenticationPrincipal UserDetails principal) {
        ForumUser source = users.findByUsernameIgnoreCase(username)
                .filter(user -> !user.isDeleted())
                .orElse(null);
        // Signed by the administrator who looked, naming who was looked up (S-92):
        // the most intrusive read of the console has to say who did it.
        audit.record(principal.getUsername(), "related_accounts_checked",
                "Consultó posibles cuentas relacionadas de " + (source == null ? "una cuenta inexistente"
                        : source.getUsername()));
        if (source == null) {
            return List.of();
        }
        Set<String> sourceAddresses = addressesOf(source);
        if (sourceAddresses.isEmpty()) {
            return List.of();
        }
        List<ForumUser> candidates = new ArrayList<>(users.findByLastIpInAndIdNotAndDeletedAtIsNull(
                sourceAddresses, source.getId()));
        // El resto de cuentas se encuentra por el historial completo de accesos.
        Set<String> knownUsernames = candidates.stream().map(ForumUser::getUsername).collect(Collectors.toSet());
        for (String address : sourceAddresses) {
            for (UserLoginIp entry : loginIps.findByIp(address)) {
                if (knownUsernames.add(entry.getUsername())) {
                    users.findByUsernameIgnoreCase(entry.getUsername())
                            .filter(user -> !user.isDeleted() && !user.getId().equals(source.getId()))
                            .ifPresent(candidates::add);
                }
            }
        }
        return candidates.stream()
                .map(user -> {
                    long shared = addressesOf(user).stream().filter(sourceAddresses::contains).count();
                    return new RelatedAccountDto(userMapper.toCard(user),
                            user.getLastIp() != null && source.getLastIp() != null
                                    && user.getLastIp().equals(source.getLastIp()),
                            shared);
                })
                .toList();
    }

    /** Every address this account has ever signed in from (server side only). */
    private Set<String> addressesOf(ForumUser user) {
        Set<String> addresses = new HashSet<>();
        if (user.getLastIp() != null) {
            addresses.add(user.getLastIp());
        }
        for (UserLoginIp entry : loginIps.findByUsername(user.getUsername())) {
            addresses.add(entry.getIp());
        }
        return addresses;
    }

    /**
     * One candidate account. The addresses never leave the server: the
     * reviewer only sees whether the last access matches and how many
     * shared entries back the hypothesis.
     */
    public record RelatedAccountDto(MemberCardDto member, boolean sharesLastAddress, long sharedAccesses) {
    }
}

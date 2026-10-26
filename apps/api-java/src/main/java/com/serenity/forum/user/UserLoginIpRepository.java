package com.serenity.forum.user;

import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;

/** Stored login addresses, the base of the related-accounts investigation. */
public interface UserLoginIpRepository extends JpaRepository<UserLoginIp, Long> {

    List<UserLoginIp> findByUsername(String username);

    List<UserLoginIp> findByIp(String ip);

    boolean existsByUsername(String username);

    boolean existsByUsernameAndIp(String username, String ip);

    void deleteByUsedAtBefore(java.time.Instant cutoff);
}

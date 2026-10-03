package com.serenity.forum.notification;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;

/**
 * Browser subscriptions owned by members.
 */
public interface PushSubscriptionRepository extends JpaRepository<PushSubscription, Long> {

    /** Active subscription with this endpoint, if any. */
    Optional<PushSubscription> findByEndpoint(String endpoint);

    /**
     * The endpoint may be logically deleted. This native lookup is the one
     * deliberate door through the entity restriction: a renewed subscription
     * restores its historical row instead of violating the endpoint unique key.
     */
    @Query(value = "select * from push_subscriptions where endpoint = :endpoint", nativeQuery = true)
    Optional<PushSubscription> findIncludingDeletedByEndpoint(@Param("endpoint") String endpoint);

    /** Active endpoints of a member, used by the delivery worker. */
    List<PushSubscription> findByUserUsername(String username);

    /** Whether a member has at least one active endpoint. */
    boolean existsByUserId(Long userId);
}

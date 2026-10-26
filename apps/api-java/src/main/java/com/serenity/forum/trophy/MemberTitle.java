package com.serenity.forum.trophy;

import java.util.Optional;

/**
 * Ordered ladder of member titles, resolved from trophy points exactly like XenForo boards do.
 */
public enum MemberTitle {

    NEW_MEMBER(0, "Nuevo miembro", "new"),
    ACTIVE_MEMBER(15, "Miembro activo", "active"),
    WELL_KNOWN_MEMBER(45, "Miembro conocido", "known"),
    FORUM_VETERAN(90, "Veterano del foro", "veteran"),
    FORUM_EXPERT(150, "Experto del foro", "expert"),
    FORUM_LEGEND(250, "Leyenda del foro", "legend");

    private final int requiredPoints;
    private final String displayName;
    private final String slug;

    MemberTitle(int requiredPoints, String displayName, String slug) {
        this.requiredPoints = requiredPoints;
        this.displayName = displayName;
        this.slug = slug;
    }

    public int getRequiredPoints() {
        return requiredPoints;
    }

    public String getDisplayName() {
        return displayName;
    }

    /**
     * Stable, language-free name of the step as the API accepts it in
     * {@code GET /api/members?rank=} and as the SPA names its CSS modifier.
     */
    public String getSlug() {
        return slug;
    }

    /** First point total that already belongs to the next step; unbounded at the top. */
    public int getPointsOfNextStep() {
        int next = ordinal() + 1;
        return next < values().length ? values()[next].requiredPoints : Integer.MAX_VALUE;
    }

    /** The step named by a slug, or empty when no step has that name. */
    public static Optional<MemberTitle> fromSlug(String slug) {
        for (MemberTitle title : values()) {
            if (title.slug.equals(slug)) {
                return Optional.of(title);
            }
        }
        return Optional.empty();
    }

    /**
     * Resolves the highest title the given amount of trophy points unlocks.
     */
    public static MemberTitle resolve(int trophyPoints) {
        MemberTitle result = NEW_MEMBER;
        for (MemberTitle title : values()) {
            if (trophyPoints >= title.requiredPoints) {
                result = title;
            }
        }
        return result;
    }
}

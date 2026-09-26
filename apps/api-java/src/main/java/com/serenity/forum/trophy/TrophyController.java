package com.serenity.forum.trophy;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Arrays;
import java.util.List;

/**
 * Trophy catalogue endpoints (help pages).
 */
@RestController
@RequestMapping("/api/trophies")
public class TrophyController {

    private final TrophyService trophyService;

    public TrophyController(TrophyService trophyService) {
        this.trophyService = trophyService;
    }

    /**
     * Lists every trophy with its points, like the XenForo trophy help page.
     */
    @GetMapping
    public List<TrophyDto> catalogue() {
        return trophyService.listDefinitions();
    }

    /**
     * The ladder of member titles in ascending order of required points.
     */
    @GetMapping("/titles")
    public List<MemberTitleDto> titles() {
        return Arrays.stream(MemberTitle.values()).map(MemberTitleDto::from).toList();
    }
}

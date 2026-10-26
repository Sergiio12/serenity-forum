package com.serenity.forum.mood;

import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import com.serenity.forum.mood.MoodDtos.MoodSummaryDto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Size;

/**
 * The member's private mood journal. Everything requires authentication and
 * every response is scoped to the caller: there is no way to read another
 * member's journal, by design.
 */
@RestController
@RequestMapping("/api/mood")
public class MoodController {

    /** Validated body of the daily check-in. */
    public record CheckInRequest(
            @Min(value = 1, message = "El ánimo se valora del 1 al 5.")
            @Max(value = 5, message = "El ánimo se valora del 1 al 5.") int mood,
            @Size(max = 500, message = "La nota admite hasta 500 caracteres.") String note) {
    }

    private final MoodService moodService;

    public MoodController(MoodService moodService) {
        this.moodService = moodService;
    }

    /**
     * Overview of the caller's journal: today, streaks and recent days.
     */
    @GetMapping("/me")
    public MoodSummaryDto mine(@AuthenticationPrincipal UserDetails principal) {
        return moodService.summary(principal.getUsername());
    }

    /**
     * Creates or replaces today's check-in.
     */
    @PutMapping("/today")
    public MoodSummaryDto today(@AuthenticationPrincipal UserDetails principal,
            @Valid @RequestBody CheckInRequest request) {
        return moodService.saveToday(principal.getUsername(), request.mood(), request.note());
    }

    /** Removes today's check-in and returns the fresh overview (S-99). */
    @DeleteMapping("/today")
    public MoodSummaryDto forgetToday(@AuthenticationPrincipal UserDetails principal) {
        return moodService.deleteToday(principal.getUsername());
    }

    /** Erases the whole journal of the caller, history included (S-99). */
    @DeleteMapping
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void clear(@AuthenticationPrincipal UserDetails principal) {
        moodService.clearJournal(principal.getUsername());
    }
}

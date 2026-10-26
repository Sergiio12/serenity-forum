package com.serenity.forum.user;

import com.serenity.forum.common.NotFoundException;
import com.serenity.forum.security.PostingRateGuard;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;

/** Public avatar reads and authenticated changes. */
@RestController
@RequestMapping("/api/members")
public class AvatarController {

    private final UserRepository users;
    private final AvatarStorageService avatars;
    private final PostingRateGuard rateGuard;

    public AvatarController(UserRepository users, AvatarStorageService avatars, PostingRateGuard rateGuard) {
        this.users = users;
        this.avatars = avatars;
        this.rateGuard = rateGuard;
    }

    @PutMapping(value = "/me/avatar", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public AvatarResponse replace(@AuthenticationPrincipal UserDetails principal,
            @RequestPart(value = "file", required = false) MultipartFile file) {
        // Counted before the image is touched: the budget is for the decoding.
        rateGuard.checkAvatar(principal.getUsername());
        return new AvatarResponse(avatars.replace(principal.getUsername(), file));
    }

    @DeleteMapping("/me/avatar")
    public ResponseEntity<Void> remove(@AuthenticationPrincipal UserDetails principal) {
        avatars.remove(principal.getUsername());
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/{username}/avatar")
    public ResponseEntity<Resource> read(@PathVariable String username) throws IOException {
        ForumUser user = users.findByUsername(username)
                .orElseThrow(() -> new NotFoundException("Usuario", username));
        Path path = avatars.existingPath(user);
        if (path == null) {
            return ResponseEntity.notFound().build();
        }
        return ResponseEntity.ok()
                .cacheControl(CacheControl.maxAge(Duration.ofMinutes(5)).cachePublic().mustRevalidate())
                .contentType(MediaType.IMAGE_JPEG)
                .contentLength(Files.size(path))
                .body(new FileSystemResource(path));
    }
}

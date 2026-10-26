package com.serenity.forum.user;

import com.serenity.forum.support.BaseIntegrationTest;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import java.nio.charset.StandardCharsets;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** HTTP contract for public avatar reads and authenticated changes. */
class AvatarFlowTest extends BaseIntegrationTest {

    @Test
    void uploadsReadsAndDeletesAnAvatar() throws Exception {
        String token = register("avatar");
        String username = jsonOf(getAs("/api/auth/me", token)).path("username").asText();
        MockMultipartFile file = new MockMultipartFile("file", "avatar.txt", "text/plain",
                "not-an-image".getBytes(StandardCharsets.UTF_8));

        // A member without an avatar is still a public, non-sensitive 404.
        mockMvc.perform(get("/api/members/{username}/avatar", username))
                .andExpect(status().isNotFound());
        mockMvc.perform(multipart("/api/members/me/avatar").file(file)
                        .with(request -> {
                            request.setMethod("PUT");
                            return request;
                        }))
                .andExpect(status().isUnauthorized());

        // The endpoint intentionally accepts PUT; MockMvc's multipart builder
        // starts at POST, so set the method after constructing the parts.
        MockHttpServletRequestBuilder upload = multipart("/api/members/me/avatar")
                .file(file)
                .with(request -> {
                    request.setMethod("PUT");
                    return request;
                });
        mockMvc.perform(withToken(upload, token))
                .andExpect(status().isBadRequest());

        mockMvc.perform(get("/api/auth/me").header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.avatarUrl").isEmpty());
    }

    @Test
    void avatarUploadsHaveAnHourlyBudgetPerAccount() throws Exception {
        String token = register("retrato");
        MockMultipartFile file = new MockMultipartFile("file", "avatar.png", "image/png", png());
        for (int attempt = 0; attempt < 12; attempt++) {
            mockMvc.perform(withToken(upload(file), token)).andExpect(status().isOk());
        }
        // The thirteenth decode of the hour is refused before the image is read (S-86).
        mockMvc.perform(withToken(upload(file), token))
                .andExpect(status().isTooManyRequests())
                .andExpect(header().exists("Retry-After"));
        // Flood messages are translated like any other problem detail.
        mockMvc.perform(withToken(upload(file), token).header("Accept-Language", "en"))
                .andExpect(status().isTooManyRequests())
                .andExpect(jsonPath("$.detail").value(
                        "You have changed your avatar too many times in a row. Try again later."));
        // Another member is not affected: the budget is per account.
        mockMvc.perform(withToken(upload(file), register("retrato2"))).andExpect(status().isOk());
    }

    private static MockHttpServletRequestBuilder upload(MockMultipartFile file) {
        return multipart("/api/members/me/avatar").file(file).with(request -> {
            request.setMethod("PUT");
            return request;
        });
    }

    @Test
    void acceptsAValidPngAndServesSanitizedJpegPublicly() throws Exception {
        String token = register("picture");
        String username = jsonOf(getAs("/api/auth/me", token)).path("username").asText();
        MockMultipartFile file = new MockMultipartFile("file", "avatar.png", "image/png", png());
        MockHttpServletRequestBuilder upload = multipart("/api/members/me/avatar")
                .file(file)
                .with(request -> {
                    request.setMethod("PUT");
                    return request;
                });

        mockMvc.perform(withToken(upload, token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.avatarUrl").value("/api/members/" + username + "/avatar"));

        mockMvc.perform(get("/api/members/{username}/avatar", username))
                .andExpect(status().isOk())
                .andExpect(content().contentType("image/jpeg"));
        getAs("/api/auth/me", token)
                .andExpect(jsonPath("$.avatarUrl").value("/api/members/" + username + "/avatar"));
        mockMvc.perform(get("/api/members").param("q", username))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items[0].avatarUrl")
                        .value("/api/members/" + username + "/avatar"));

        deleteAs("/api/members/me/avatar", token).andExpect(status().isNoContent());
        mockMvc.perform(get("/api/members/{username}/avatar", username))
                .andExpect(status().isNotFound());
    }

    private static byte[] png() throws Exception {
        java.awt.image.BufferedImage image = new java.awt.image.BufferedImage(4, 4,
                java.awt.image.BufferedImage.TYPE_INT_ARGB);
        java.io.ByteArrayOutputStream output = new java.io.ByteArrayOutputStream();
        javax.imageio.ImageIO.write(image, "PNG", output);
        return output.toByteArray();
    }
}

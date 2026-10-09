package com.serenity.forum.user;

import com.serenity.forum.support.BaseIntegrationTest;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import java.nio.charset.StandardCharsets;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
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

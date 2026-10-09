package com.serenity.forum.user;

import com.serenity.forum.common.BadRequestException;
import com.serenity.forum.config.StorageProperties;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.mock.web.MockMultipartFile;

import javax.imageio.ImageIO;
import java.awt.Color;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import org.junit.jupiter.api.extension.ExtendWith;

/** Unit-level safety contract for avatar validation and storage. */
@ExtendWith(MockitoExtension.class)
class AvatarStorageServiceTest {

    @TempDir
    Path directory;

    @Mock
    private UserRepository users;

    private AvatarStorageService avatars;
    private ForumUser user;

    @BeforeEach
    void setUp() {
        avatars = new AvatarStorageService(
                new StorageProperties(directory.toString(), 1_048_576, 4_194_304, 512), users);
        user = new ForumUser();
        user.setUsername("nube_tinta");
        when(users.findByUsername("nube_tinta")).thenReturn(Optional.of(user));
    }

    @Test
    void decodesAndReencodesTheImageWithAGeneratedKey() throws Exception {
        MockMultipartFile upload = new MockMultipartFile("file", "avatar.png", "image/png", png(24, 12));

        String url = avatars.replace("nube_tinta", upload);

        assertThat(url).isEqualTo("/api/members/nube_tinta/avatar");
        assertThat(user.getAvatarKey()).matches("[0-9a-f-]{36}\\.jpg");
        Path stored = directory.resolve(user.getAvatarKey());
        assertThat(stored).isRegularFile();
        assertThat(ImageIO.read(stored.toFile())).isNotNull();
        verify(users).save(user);
    }

    @Test
    void rejectsAFileThatIsNotAnImage() {
        MockMultipartFile upload = new MockMultipartFile("file", "avatar.txt", "text/plain", "not an image".getBytes());

        assertThatThrownBy(() -> avatars.replace("nube_tinta", upload))
                .isInstanceOf(BadRequestException.class)
                .hasMessageContaining("imagen");
    }

    @Test
    void rejectsAnImageOverThePixelBudgetBeforeDecodingIt() throws Exception {
        AvatarStorageService bounded = new AvatarStorageService(
                new StorageProperties(directory.toString(), 1_048_576, 100, 512), users);
        MockMultipartFile upload = new MockMultipartFile("file", "large.png", "image/png", png(11, 10));

        assertThatThrownBy(() -> bounded.replace("nube_tinta", upload))
                .isInstanceOf(BadRequestException.class)
                .hasMessageContaining("píxeles");
        assertThat(user.getAvatarKey()).isNull();
    }

    @Test
    void removesTheDatabaseKeyAndTheStoredFile() throws Exception {
        MockMultipartFile upload = new MockMultipartFile("file", "avatar.png", "image/png", png(8, 8));
        avatars.replace("nube_tinta", upload);
        Path stored = directory.resolve(user.getAvatarKey());

        avatars.remove("nube_tinta");

        assertThat(user.getAvatarKey()).isNull();
        assertThat(Files.exists(stored)).isFalse();
    }

    private static byte[] png(int width, int height) throws Exception {
        BufferedImage image = new BufferedImage(width, height, BufferedImage.TYPE_INT_ARGB);
        for (int x = 0; x < width; x++) {
            for (int y = 0; y < height; y++) {
                image.setRGB(x, y, Color.BLUE.getRGB());
            }
        }
        ByteArrayOutputStream output = new ByteArrayOutputStream();
        ImageIO.write(image, "PNG", output);
        return output.toByteArray();
    }
}

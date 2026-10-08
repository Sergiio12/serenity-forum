package com.serenity.forum.user;

import com.serenity.forum.common.BadRequestException;
import com.serenity.forum.common.NotFoundException;
import com.serenity.forum.config.StorageProperties;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.util.Iterator;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;

import javax.imageio.IIOImage;
import javax.imageio.ImageIO;
import javax.imageio.ImageReader;
import javax.imageio.ImageWriteParam;
import javax.imageio.ImageWriter;
import javax.imageio.stream.ImageInputStream;
import javax.imageio.stream.ImageOutputStream;

/**
 * Validates and stores profile avatars outside the classpath.
 *
 * <p>The browser's content type and filename are never trusted. ImageIO reads
 * the actual image header, dimensions are checked before pixels are decoded,
 * and the result is re-encoded as a generated JPEG key. The API therefore
 * never serves an uploaded executable or a path chosen by a member.</p>
 */
@Service
public class AvatarStorageService {

    private static final String JPEG_EXTENSION = ".jpg";
    private static final Set<String> ALLOWED_FORMATS = Set.of("png", "jpeg", "jpg", "gif");

    private final StorageProperties properties;
    private final UserRepository users;

    public AvatarStorageService(StorageProperties properties, UserRepository users) {
        this.properties = properties;
        this.users = users;
    }

    /**
     * Replaces the member avatar and returns its stable public URL.
     */
    @Transactional
    public String replace(String username, MultipartFile file) {
        ForumUser user = users.findByUsername(username)
                .orElseThrow(() -> new NotFoundException("Usuario", username));
        validateSize(file);
        BufferedImage source = readImage(file);
        BufferedImage normalized = normalize(source);
        String key = UUID.randomUUID() + JPEG_EXTENSION;
        Path target = pathFor(key);
        try {
            Files.createDirectories(storageDirectory());
            writeJpeg(normalized, target);
            if (Files.size(target) > properties.maxAvatarBytes()) {
                deleteQuietly(target);
                throw new BadRequestException("La imagen supera el límite de tamaño tras optimizarse.");
            }
            String previous = user.getAvatarKey();
            user.setAvatarKey(key);
            try {
                users.save(user);
            } catch (RuntimeException failure) {
                deleteQuietly(target);
                throw failure;
            }
            deleteQuietly(previous == null ? null : pathFor(previous));
            return "/api/members/" + user.getUsername() + "/avatar";
        } catch (IOException failure) {
            deleteQuietly(target);
            throw new IllegalStateException("No se pudo guardar el avatar.", failure);
        }
    }

    /** Removes the current key and its file, idempotently. */
    @Transactional
    public void remove(String username) {
        ForumUser user = users.findByUsername(username)
                .orElseThrow(() -> new NotFoundException("Usuario", username));
        String previous = user.getAvatarKey();
        if (previous == null) {
            return;
        }
        user.setAvatarKey(null);
        users.save(user);
        deleteQuietly(pathFor(previous));
    }

    /** Resolves a stored avatar or returns null when the member has none. */
    public Path existingPath(ForumUser user) {
        if (user.getAvatarKey() == null) {
            return null;
        }
        Path candidate = pathFor(user.getAvatarKey());
        return Files.isRegularFile(candidate) ? candidate : null;
    }

    private void validateSize(MultipartFile file) {
        if (file == null || file.isEmpty()) {
            throw new BadRequestException("Selecciona una imagen de avatar.");
        }
        if (file.getSize() > properties.maxAvatarBytes()) {
            throw new BadRequestException("El avatar no puede superar " + properties.maxAvatarBytes() + " bytes.");
        }
    }

    private BufferedImage readImage(MultipartFile file) {
        try (InputStream raw = file.getInputStream(); ImageInputStream input = ImageIO.createImageInputStream(raw)) {
            if (input == null) {
                throw new BadRequestException("El archivo no contiene una imagen reconocible.");
            }
            Iterator<ImageReader> readers = ImageIO.getImageReaders(input);
            if (!readers.hasNext()) {
                throw new BadRequestException("Usa una imagen PNG, JPEG o GIF válida.");
            }
            ImageReader reader = readers.next();
            try {
                reader.setInput(input, true, true);
                String format = reader.getFormatName().toLowerCase(Locale.ROOT);
                if (!ALLOWED_FORMATS.contains(format)) {
                    throw new BadRequestException("Usa una imagen PNG, JPEG o GIF válida.");
                }
                int width = reader.getWidth(0);
                int height = reader.getHeight(0);
                if (width <= 0 || height <= 0
                        || (long) width * height > properties.maxAvatarPixels()) {
                    throw new BadRequestException("La imagen tiene demasiados píxeles para un avatar.");
                }
                BufferedImage image = reader.read(0);
                if (image == null) {
                    throw new BadRequestException("No se pudo decodificar la imagen.");
                }
                return image;
            } finally {
                reader.dispose();
            }
        } catch (IOException failure) {
            throw new BadRequestException("No se pudo leer la imagen.");
        }
    }

    private BufferedImage normalize(BufferedImage source) {
        int longest = Math.max(source.getWidth(), source.getHeight());
        double scale = Math.min(1d, (double) properties.maxAvatarDimension() / longest);
        int width = Math.max(1, (int) Math.round(source.getWidth() * scale));
        int height = Math.max(1, (int) Math.round(source.getHeight() * scale));
        BufferedImage normalized = new BufferedImage(width, height, BufferedImage.TYPE_INT_RGB);
        Graphics2D graphics = normalized.createGraphics();
        try {
            graphics.setColor(Color.WHITE);
            graphics.fillRect(0, 0, width, height);
            graphics.setRenderingHint(RenderingHints.KEY_INTERPOLATION,
                    RenderingHints.VALUE_INTERPOLATION_BICUBIC);
            graphics.setRenderingHint(RenderingHints.KEY_RENDERING, RenderingHints.VALUE_RENDER_QUALITY);
            graphics.drawImage(source, 0, 0, width, height, null);
        } finally {
            graphics.dispose();
        }
        return normalized;
    }

    private void writeJpeg(BufferedImage image, Path target) throws IOException {
        Iterator<ImageWriter> writers = ImageIO.getImageWritersByFormatName("jpeg");
        if (!writers.hasNext()) {
            throw new IOException("No hay un codificador JPEG disponible.");
        }
        ImageWriter writer = writers.next();
        try (ImageOutputStream output = ImageIO.createImageOutputStream(Files.newOutputStream(target,
                StandardOpenOption.CREATE_NEW, StandardOpenOption.WRITE))) {
            writer.setOutput(output);
            ImageWriteParam params = writer.getDefaultWriteParam();
            if (params.canWriteCompressed()) {
                params.setCompressionMode(ImageWriteParam.MODE_EXPLICIT);
                params.setCompressionQuality(0.86f);
            }
            writer.write(null, new IIOImage(image, null, null), params);
        } finally {
            writer.dispose();
        }
    }

    private Path storageDirectory() {
        return Path.of(properties.avatarDirectory()).toAbsolutePath().normalize();
    }

    private Path pathFor(String key) {
        if (key == null || !key.matches("[0-9a-fA-F-]{36}\\.jpg")) {
            throw new IllegalStateException("Clave de avatar inválida.");
        }
        Path directory = storageDirectory();
        Path candidate = directory.resolve(key).normalize();
        if (!directory.equals(candidate.getParent())) {
            throw new IllegalStateException("Ruta de avatar inválida.");
        }
        return candidate;
    }

    private static void deleteQuietly(Path path) {
        if (path == null) {
            return;
        }
        try {
            Files.deleteIfExists(path);
        } catch (IOException ignored) {
            // A stale file is harmless; the database key is already authoritative.
        }
    }
}

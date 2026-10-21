package com.serenity.forum.security;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.serenity.forum.common.ProblemResponses;
import com.serenity.forum.common.i18n.ServerMessages;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ReadListener;
import jakarta.servlet.ServletException;
import jakarta.servlet.ServletInputStream;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletRequestWrapper;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.Locale;

/**
 * Refuses request bodies above a fixed size before anything reads them.
 * Tomcat only bounds form posts and Spring only bounds multipart uploads: a
 * JSON body had no ceiling, so an anonymous caller could stream hundreds of
 * megabytes into {@code POST /api/auth/login} and have Jackson materialise
 * them on the heap before validation said "too long" (S-23). The reference
 * deployment caps bodies in nginx too (2m); this is the same wall inside the
 * process, for whoever reaches it without nginx.
 *
 * <p>A declared {@code Content-Length} above the limit is answered with 413
 * without touching the stream; a chunked body is counted as it is read and
 * cut at the same limit, which surfaces as a 413 from the exception handler.
 */
@Component
public class RequestBodyLimitFilter extends OncePerRequestFilter {

    /** Default ceiling, the same as {@code spring.servlet.multipart.max-request-size}: 2 MiB. */
    public static final long DEFAULT_MAX_BYTES = 2L * 1024 * 1024;

    private final long maxBytes;
    private final ObjectMapper objectMapper;
    private final ServerMessages messages;

    public RequestBodyLimitFilter(@Value("${serenity.security.max-request-bytes:" + DEFAULT_MAX_BYTES + "}")
            long maxBytes, ObjectMapper objectMapper, ServerMessages messages) {
        this.maxBytes = maxBytes > 0 ? maxBytes : DEFAULT_MAX_BYTES;
        this.objectMapper = objectMapper;
        this.messages = messages;
    }

    public long maxBytes() {
        return maxBytes;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        long declared = request.getContentLengthLong();
        if (declared > maxBytes) {
            Locale locale = messages.localeOf(request);
            ProblemResponses.write(objectMapper, response, HttpServletResponse.SC_REQUEST_ENTITY_TOO_LARGE,
                    messages.translate("Petición demasiado grande", locale),
                    messages.translate("El cuerpo de la petición supera el máximo permitido.", locale),
                    request.getRequestURI());
            return;
        }
        if (declared < 0) {
            chain.doFilter(new CountingRequest(request, maxBytes), response);
            return;
        }
        chain.doFilter(request, response);
    }

    /** Thrown while reading a chunked body that grew past the limit. */
    public static final class BodyTooLargeException extends IOException {
        public BodyTooLargeException(long limit) {
            super("El cuerpo de la petición supera los " + limit + " bytes permitidos.");
        }
    }

    /** A request whose body stream counts what passes and stops at the limit. */
    private static final class CountingRequest extends HttpServletRequestWrapper {
        private final long limit;
        private ServletInputStream stream;

        CountingRequest(HttpServletRequest request, long limit) {
            super(request);
            this.limit = limit;
        }

        @Override
        public ServletInputStream getInputStream() throws IOException {
            if (stream == null) {
                stream = new CountingStream(super.getInputStream(), limit);
            }
            return stream;
        }
    }

    private static final class CountingStream extends ServletInputStream {
        private final ServletInputStream delegate;
        private final long limit;
        private long read;

        CountingStream(ServletInputStream delegate, long limit) {
            this.delegate = delegate;
            this.limit = limit;
        }

        @Override
        public int read() throws IOException {
            int value = delegate.read();
            if (value >= 0) {
                count(1);
            }
            return value;
        }

        @Override
        public int read(byte[] buffer, int offset, int length) throws IOException {
            int count = delegate.read(buffer, offset, length);
            if (count > 0) {
                count(count);
            }
            return count;
        }

        private void count(int bytes) throws IOException {
            read += bytes;
            if (read > limit) {
                throw new BodyTooLargeException(limit);
            }
        }

        @Override
        public boolean isFinished() {
            return delegate.isFinished();
        }

        @Override
        public boolean isReady() {
            return delegate.isReady();
        }

        @Override
        public void setReadListener(ReadListener listener) {
            delegate.setReadListener(listener);
        }

        @Override
        public void close() throws IOException {
            delegate.close();
        }
    }
}

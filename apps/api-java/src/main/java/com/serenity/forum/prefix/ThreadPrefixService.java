package com.serenity.forum.prefix;

import com.serenity.forum.common.NotFoundException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Locale;

/**
 * Prefix use cases: listing the catalog and resolving keys from requests.
 */
@Service
public class ThreadPrefixService {

    private final ThreadPrefixRepository prefixes;

    public ThreadPrefixService(ThreadPrefixRepository prefixes) {
        this.prefixes = prefixes;
    }

    /**
     * The whole prefix catalog in display order.
     */
    @Transactional(readOnly = true)
    public List<PrefixDto> list() {
        return prefixes.findAllByOrderByDisplayOrderAsc().stream().map(PrefixDto::from).toList();
    }

    /**
     * Resolves a prefix key coming from a request. A blank key clears the
     * prefix; an unknown key fails with a 404.
     */
    @Transactional
    public ThreadPrefix resolve(String key) {
        if (key == null || key.isBlank()) {
            return null;
        }
        return prefixes.findByPrefixKey(key.trim().toUpperCase(Locale.ROOT))
                .orElseThrow(() -> new NotFoundException("Prefijo", key));
    }
}

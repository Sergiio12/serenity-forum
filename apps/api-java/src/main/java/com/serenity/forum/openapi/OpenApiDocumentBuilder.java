package com.serenity.forum.openapi;

import com.serenity.forum.common.ApplicationVersion;
import com.serenity.forum.config.PublicRoutes;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.core.DefaultParameterNameDiscoverer;
import org.springframework.core.MethodParameter;
import org.springframework.core.io.Resource;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Component;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMethod;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.ValueConstants;
import org.springframework.web.method.HandlerMethod;
import org.springframework.web.servlet.mvc.method.RequestMappingInfo;
import org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerMapping;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.lang.reflect.ParameterizedType;
import java.lang.reflect.Type;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.TreeSet;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Builds the OpenAPI 3.0 document of this API from the controllers Spring
 * has already mapped: every route under {@code /api}, its path, query and
 * header parameters, its request body, its success status and the shape of
 * its answer, read by reflection from the handler methods and their record
 * types. Nothing is annotated by hand, so the document cannot say something
 * the code does not do; what the code does not express (prose about intent,
 * examples) lives in {@code docs/API.md}.
 */
@Component
public class OpenApiDocumentBuilder {

    static final String PROBLEM_SCHEMA = "ProblemDetail";
    private static final String API_PREFIX = "/api/";
    private static final String REF_PREFIX = "#/components/schemas/";
    private static final Pattern PATH_VARIABLE = Pattern.compile("\\{([^/{}:]+)(?::[^/{}]*)?}");
    private static final List<RequestMethod> METHOD_ORDER = List.of(RequestMethod.GET, RequestMethod.POST,
            RequestMethod.PUT, RequestMethod.PATCH, RequestMethod.DELETE);
    private static final DefaultParameterNameDiscoverer PARAMETER_NAMES = new DefaultParameterNameDiscoverer();

    private final RequestMappingHandlerMapping mapping;
    private final String version;

    public OpenApiDocumentBuilder(
            @Qualifier("requestMappingHandlerMapping") RequestMappingHandlerMapping mapping,
            ApplicationVersion version) {
        this.mapping = mapping;
        this.version = version.value();
    }

    /** The whole document, as a tree Jackson serialises to JSON. */
    public Map<String, Object> build() {
        SchemaRegistry registry = new SchemaRegistry();
        Set<String> operationIds = new HashSet<>();
        Map<String, Map<String, Object>> paths = new TreeMap<>();
        Set<String> tags = new TreeSet<>();

        List<Map.Entry<RequestMappingInfo, HandlerMethod>> handlers =
                new ArrayList<>(mapping.getHandlerMethods().entrySet());
        for (Map.Entry<RequestMappingInfo, HandlerMethod> entry : handlers) {
            RequestMappingInfo info = entry.getKey();
            HandlerMethod handler = entry.getValue();
            for (String path : patternsOf(info)) {
                if (!path.startsWith(API_PREFIX)) {
                    continue;
                }
                String template = PATH_VARIABLE.matcher(path).replaceAll("{$1}");
                for (RequestMethod method : methodsOf(info)) {
                    Map<String, Object> operation = operation(info, handler, template, method, registry,
                            operationIds);
                    tags.add(tagOf(handler));
                    paths.computeIfAbsent(template, key -> new LinkedHashMap<>())
                            .put(method.name().toLowerCase(Locale.ROOT), operation);
                }
            }
        }
        // Spring hands the mappings out in no useful order; the paths are
        // already sorted, now sort the methods of each path.
        Map<String, Map<String, Object>> ordered = new TreeMap<>();
        paths.forEach((path, operations) -> {
            Map<String, Object> byMethod = new LinkedHashMap<>();
            for (RequestMethod method : METHOD_ORDER) {
                String key = method.name().toLowerCase(Locale.ROOT);
                if (operations.containsKey(key)) {
                    byMethod.put(key, operations.get(key));
                }
            }
            ordered.put(path, byMethod);
        });

        Map<String, Object> document = new LinkedHashMap<>();
        document.put("openapi", "3.0.3");
        document.put("info", info());
        document.put("servers", List.of(Map.of("url", "/")));
        List<Map<String, Object>> tagList = new ArrayList<>();
        for (String tag : tags) {
            tagList.add(Map.of("name", tag));
        }
        document.put("tags", tagList);
        document.put("paths", ordered);
        Map<String, Object> schemas = new TreeMap<>(registry.schemas());
        schemas.put(PROBLEM_SCHEMA, SchemaRegistry.problemDetail());
        Map<String, Object> components = new LinkedHashMap<>();
        components.put("schemas", schemas);
        components.put("securitySchemes", Map.of("bearerAuth",
                Map.of("type", "http", "scheme", "bearer", "bearerFormat", "JWT",
                        "description", "Token de sesión que devuelve POST /api/auth/login.")));
        document.put("components", components);
        document.put("security", List.of(Map.of("bearerAuth", List.of())));
        return document;
    }

    private Map<String, Object> info() {
        Map<String, Object> info = new LinkedHashMap<>();
        info.put("title", "Serenity Forum API");
        info.put("version", version);
        info.put("description", "Contrato generado a partir de los controladores en ejecución. "
                + "Las rutas, parámetros, cuerpos y respuestas salen del código; la intención de cada ruta, "
                + "sus límites y ejemplos están en docs/API.md. Los errores siguen RFC 7807 "
                + "(application/problem+json).");
        info.put("license", Map.of("name", "AGPL-3.0-or-later", "url", "https://www.gnu.org/licenses/agpl-3.0.html"));
        return info;
    }

    private Map<String, Object> operation(RequestMappingInfo info, HandlerMethod handler, String template,
            RequestMethod method, SchemaRegistry registry, Set<String> operationIds) {
        Map<String, Object> operation = new LinkedHashMap<>();
        operation.put("tags", List.of(tagOf(handler)));
        operation.put("operationId", operationId(handler, operationIds));

        List<Map<String, Object>> parameters = new ArrayList<>();
        Map<String, Object> requestBody = null;
        Set<String> pathNames = new HashSet<>();
        for (MethodParameter parameter : handler.getMethodParameters()) {
            parameter.initParameterNameDiscovery(PARAMETER_NAMES);
            PathVariable pathVariable = parameter.getParameterAnnotation(PathVariable.class);
            RequestParam requestParam = parameter.getParameterAnnotation(RequestParam.class);
            RequestHeader requestHeader = parameter.getParameterAnnotation(RequestHeader.class);
            RequestBody body = parameter.getParameterAnnotation(RequestBody.class);
            RequestPart part = parameter.getParameterAnnotation(RequestPart.class);
            if (pathVariable != null) {
                String name = firstNonBlank(pathVariable.value(), pathVariable.name(), parameter.getParameterName());
                pathNames.add(name);
                parameters.add(parameter(name, "path", true, null,
                        registry.schemaOf(parameter.getGenericParameterType())));
            } else if (requestParam != null) {
                String name = firstNonBlank(requestParam.value(), requestParam.name(), parameter.getParameterName());
                boolean hasDefault = !ValueConstants.DEFAULT_NONE.equals(requestParam.defaultValue());
                Map<String, Object> schema = registry.schemaOf(parameter.getGenericParameterType());
                parameters.add(parameter(name, "query", requestParam.required() && !hasDefault,
                        hasDefault ? requestParam.defaultValue() : null, schema));
            } else if (requestHeader != null) {
                String name = firstNonBlank(requestHeader.value(), requestHeader.name(), parameter.getParameterName());
                boolean hasDefault = !ValueConstants.DEFAULT_NONE.equals(requestHeader.defaultValue());
                parameters.add(parameter(name, "header", requestHeader.required() && !hasDefault,
                        hasDefault ? requestHeader.defaultValue() : null, SchemaRegistry.string(null)));
            } else if (body != null) {
                requestBody = requestBody(MediaType.APPLICATION_JSON_VALUE,
                        registry.schemaOf(parameter.getGenericParameterType()), body.required());
            } else if (part != null) {
                String name = firstNonBlank(part.value(), part.name(), parameter.getParameterName());
                Map<String, Object> schema = new LinkedHashMap<>();
                schema.put("type", "object");
                schema.put("properties", Map.of(name, SchemaRegistry.string("binary")));
                schema.put("required", List.of(name));
                requestBody = requestBody(MediaType.MULTIPART_FORM_DATA_VALUE, schema, part.required());
            }
        }
        // A variable in the template no parameter reads is still part of the URL.
        Matcher matcher = PATH_VARIABLE.matcher(template);
        while (matcher.find()) {
            if (pathNames.add(matcher.group(1))) {
                parameters.add(parameter(matcher.group(1), "path", true, null, SchemaRegistry.string(null)));
            }
        }
        if (!parameters.isEmpty()) {
            operation.put("parameters", parameters);
        }
        if (requestBody != null) {
            operation.put("requestBody", requestBody);
        }
        operation.put("responses", responses(info, handler, registry));
        if (PublicRoutes.isPublic(method.name(), template)) {
            operation.put("security", List.of());
        }
        return operation;
    }

    private Map<String, Object> responses(RequestMappingInfo info, HandlerMethod handler, SchemaRegistry registry) {
        ResponseStatus annotated = handler.getMethodAnnotation(ResponseStatus.class);
        HttpStatus status = annotated == null ? HttpStatus.OK : annotated.value();
        Type returned = handler.getMethod().getGenericReturnType();
        if (returned instanceof ParameterizedType parameterized
                && ResponseEntity.class.equals(parameterized.getRawType())) {
            returned = parameterized.getActualTypeArguments()[0];
        } else if (ResponseEntity.class.equals(returned)) {
            returned = Object.class;
        }

        Map<String, Object> success = new LinkedHashMap<>();
        success.put("description", status.getReasonPhrase());
        Map<String, Object> content = successContent(info, handler, returned, registry);
        if (content != null && status != HttpStatus.NO_CONTENT) {
            success.put("content", content);
        }

        Map<String, Object> responses = new LinkedHashMap<>();
        responses.put(Integer.toString(status.value()), success);
        Map<String, Object> problem = new LinkedHashMap<>();
        problem.put("description", "Error: 400 datos inválidos, 401 sin sesión, 403 sin permiso, 404 no existe, "
                + "409 conflicto, 429 límite alcanzado.");
        problem.put("content", Map.of(MediaType.APPLICATION_PROBLEM_JSON_VALUE,
                Map.of("schema", Map.of("$ref", REF_PREFIX + PROBLEM_SCHEMA))));
        responses.put("default", problem);
        return responses;
    }

    private static Map<String, Object> successContent(RequestMappingInfo info, HandlerMethod handler, Type returned,
            SchemaRegistry registry) {
        Class<?> raw = returned instanceof ParameterizedType p ? (Class<?>) p.getRawType()
                : returned instanceof Class<?> c ? c : Object.class;
        if (void.class.equals(raw) || Void.class.equals(raw)) {
            return null;
        }
        String mediaType = MediaType.APPLICATION_JSON_VALUE;
        Set<MediaType> produces = info.getProducesCondition().getProducibleMediaTypes();
        if (!produces.isEmpty()) {
            mediaType = produces.iterator().next().toString();
        } else if (SseEmitter.class.isAssignableFrom(raw)) {
            mediaType = MediaType.TEXT_EVENT_STREAM_VALUE;
        } else if (Resource.class.isAssignableFrom(raw) || byte[].class.equals(raw)) {
            mediaType = MediaType.APPLICATION_OCTET_STREAM_VALUE;
        } else if (CharSequence.class.isAssignableFrom(raw)) {
            mediaType = MediaType.TEXT_PLAIN_VALUE;
        }
        Map<String, Object> schema = SseEmitter.class.isAssignableFrom(raw)
                ? SchemaRegistry.string(null)
                : registry.schemaOf(returned);
        return Map.of(mediaType, Map.of("schema", schema));
    }

    private static Map<String, Object> requestBody(String mediaType, Map<String, Object> schema, boolean required) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("required", required);
        body.put("content", Map.of(mediaType, Map.of("schema", schema)));
        return body;
    }

    private static Map<String, Object> parameter(String name, String in, boolean required, String defaultValue,
            Map<String, Object> schema) {
        Map<String, Object> parameter = new LinkedHashMap<>();
        parameter.put("name", name);
        parameter.put("in", in);
        parameter.put("required", required);
        Map<String, Object> withDefault = new LinkedHashMap<>(schema);
        if (defaultValue != null) {
            withDefault.put("default", defaultValue);
        }
        parameter.put("schema", withDefault);
        return parameter;
    }

    private static Set<String> patternsOf(RequestMappingInfo info) {
        if (info.getPathPatternsCondition() != null) {
            return info.getPathPatternsCondition().getPatternValues();
        }
        return info.getPatternsCondition() == null ? Set.of() : info.getPatternsCondition().getPatterns();
    }

    private static List<RequestMethod> methodsOf(RequestMappingInfo info) {
        Set<RequestMethod> declared = info.getMethodsCondition().getMethods();
        List<RequestMethod> methods = new ArrayList<>();
        for (RequestMethod method : METHOD_ORDER) {
            if (declared.contains(method)) {
                methods.add(method);
            }
        }
        return methods;
    }

    private static String tagOf(HandlerMethod handler) {
        String name = handler.getBeanType().getSimpleName();
        return name.endsWith("Controller") ? name.substring(0, name.length() - "Controller".length()) : name;
    }

    private static String operationId(HandlerMethod handler, Set<String> taken) {
        String base = tagOf(handler) + "." + handler.getMethod().getName();
        String candidate = base;
        int suffix = 2;
        while (!taken.add(candidate)) {
            candidate = base + suffix++;
        }
        return candidate;
    }

    private static String firstNonBlank(String... values) {
        for (String value : values) {
            if (value != null && !value.isBlank()) {
                return value;
            }
        }
        return "";
    }
}

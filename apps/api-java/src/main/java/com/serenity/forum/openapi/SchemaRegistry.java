package com.serenity.forum.openapi;

import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import org.springframework.core.io.Resource;
import org.springframework.http.ProblemDetail;

import java.lang.reflect.AnnotatedElement;
import java.lang.reflect.Method;
import java.lang.reflect.Modifier;
import java.lang.reflect.ParameterizedType;
import java.lang.reflect.RecordComponent;
import java.lang.reflect.Type;
import java.lang.reflect.TypeVariable;
import java.lang.reflect.WildcardType;
import java.math.BigDecimal;
import java.math.BigInteger;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.OffsetDateTime;
import java.time.ZonedDateTime;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.SortedMap;
import java.util.TreeMap;
import java.util.UUID;

/**
 * Turns the Java types of the controllers into JSON Schema objects for the
 * OpenAPI document. Records —every DTO of this API is one— become named
 * schemas under {@code components/schemas} and are referenced by
 * {@code $ref}, which also keeps a self-referencing type from recursing;
 * the primitives, the date and time types, enums, collections, maps and
 * {@code Optional} are mapped inline. Bean Validation annotations on record
 * components become the matching constraints, so a request body says what
 * the server will refuse.
 */
final class SchemaRegistry {

    private static final String REF_PREFIX = "#/components/schemas/";

    private final SortedMap<String, Map<String, Object>> schemas = new TreeMap<>();
    private final Map<Type, String> names = new HashMap<>();

    /** The schemas registered so far, by name, ready for {@code components}. */
    SortedMap<String, Map<String, Object>> schemas() {
        return Collections.unmodifiableSortedMap(schemas);
    }

    /** The schema (inline or a {@code $ref}) of a Java type. */
    Map<String, Object> schemaOf(Type type) {
        return schemaOf(type, Map.of());
    }

    /** The schema of a type seen through the type arguments of its enclosing generic record. */
    private Map<String, Object> schemaOf(Type type, Map<TypeVariable<?>, Type> bindings) {
        if (type instanceof TypeVariable<?> variable) {
            Type bound = bindings.get(variable);
            return bound == null ? anything() : schemaOf(bound, bindings);
        }
        if (type instanceof WildcardType wildcard) {
            Type[] upper = wildcard.getUpperBounds();
            return upper.length == 0 ? anything() : schemaOf(upper[0], bindings);
        }
        if (type instanceof ParameterizedType parameterized) {
            return parameterizedSchema(parameterized, bindings);
        }
        if (type instanceof Class<?> raw) {
            return classSchema(raw, bindings);
        }
        return anything();
    }

    private Map<String, Object> parameterizedSchema(ParameterizedType type, Map<TypeVariable<?>, Type> bindings) {
        Class<?> raw = (Class<?>) type.getRawType();
        Type[] arguments = type.getActualTypeArguments();
        if (Optional.class.equals(raw)) {
            return nullable(schemaOf(arguments[0], bindings));
        }
        if (Iterable.class.isAssignableFrom(raw)) {
            return array(schemaOf(arguments[0], bindings));
        }
        if (Map.class.isAssignableFrom(raw)) {
            return object(Map.of("additionalProperties", schemaOf(arguments[1], bindings)));
        }
        if (raw.isRecord()) {
            Map<TypeVariable<?>, Type> inner = new HashMap<>();
            TypeVariable<?>[] variables = raw.getTypeParameters();
            for (int i = 0; i < variables.length && i < arguments.length; i++) {
                Type resolved = arguments[i] instanceof TypeVariable<?> v && bindings.containsKey(v)
                        ? bindings.get(v) : arguments[i];
                inner.put(variables[i], resolved);
            }
            return ref(raw, type, inner);
        }
        return classSchema(raw, bindings);
    }

    private Map<String, Object> classSchema(Class<?> raw, Map<TypeVariable<?>, Type> bindings) {
        if (raw.isArray()) {
            return byte.class.equals(raw.getComponentType())
                    ? string("byte")
                    : array(schemaOf(raw.getComponentType(), bindings));
        }
        if (raw.isEnum()) {
            List<String> values = new ArrayList<>();
            for (Object constant : raw.getEnumConstants()) {
                values.add(((Enum<?>) constant).name());
            }
            return object(Map.of("type", "string", "enum", values));
        }
        if (raw.isRecord()) {
            return ref(raw, raw, bindings);
        }
        if (CharSequence.class.isAssignableFrom(raw) || Character.class.equals(raw) || char.class.equals(raw)) {
            return string(null);
        }
        if (UUID.class.equals(raw)) {
            return string("uuid");
        }
        if (Instant.class.equals(raw) || OffsetDateTime.class.equals(raw) || ZonedDateTime.class.equals(raw)
                || LocalDateTime.class.equals(raw)) {
            return string("date-time");
        }
        if (LocalDate.class.equals(raw)) {
            return string("date");
        }
        if (boolean.class.equals(raw) || Boolean.class.equals(raw)) {
            return object(Map.of("type", "boolean"));
        }
        if (int.class.equals(raw) || Integer.class.equals(raw) || short.class.equals(raw) || Short.class.equals(raw)
                || byte.class.equals(raw) || Byte.class.equals(raw)) {
            return object(Map.of("type", "integer", "format", "int32"));
        }
        if (long.class.equals(raw) || Long.class.equals(raw) || BigInteger.class.equals(raw)) {
            return object(Map.of("type", "integer", "format", "int64"));
        }
        if (double.class.equals(raw) || Double.class.equals(raw) || float.class.equals(raw)
                || Float.class.equals(raw) || BigDecimal.class.equals(raw) || Number.class.isAssignableFrom(raw)) {
            return object(Map.of("type", "number"));
        }
        if (Iterable.class.isAssignableFrom(raw)) {
            return array(anything());
        }
        if (Map.class.isAssignableFrom(raw)) {
            return object(Map.of("additionalProperties", anything()));
        }
        if (Resource.class.isAssignableFrom(raw)) {
            return string("binary");
        }
        if (ProblemDetail.class.equals(raw)) {
            return problemDetail();
        }
        return anything();
    }

    /** Registers the record once and answers with a reference to it. */
    private Map<String, Object> ref(Class<?> record, Type key, Map<TypeVariable<?>, Type> bindings) {
        String name = names.get(key);
        if (name == null) {
            name = nameOf(record, bindings);
            names.put(key, name);
            // Reserve the name before describing the components, so a record
            // that contains itself resolves to the reference instead of looping.
            schemas.put(name, Map.of());
            schemas.put(name, recordSchema(record, bindings));
        }
        return object(Map.of("$ref", REF_PREFIX + name));
    }

    private String nameOf(Class<?> record, Map<TypeVariable<?>, Type> bindings) {
        StringBuilder name = new StringBuilder(record.getSimpleName());
        for (TypeVariable<?> variable : record.getTypeParameters()) {
            Type bound = bindings.get(variable);
            if (bound instanceof Class<?> clazz) {
                name.append(clazz.getSimpleName());
            } else if (bound instanceof ParameterizedType parameterized) {
                name.append(((Class<?>) parameterized.getRawType()).getSimpleName());
            }
        }
        return name.toString();
    }

    private Map<String, Object> recordSchema(Class<?> record, Map<TypeVariable<?>, Type> bindings) {
        Map<String, Object> properties = new LinkedHashMap<>();
        List<String> required = new ArrayList<>();
        for (RecordComponent component : record.getRecordComponents()) {
            Map<String, Object> schema = new LinkedHashMap<>(schemaOf(component.getGenericType(), bindings));
            if (applyConstraints(constraintsOf(record, component), component.getType(), schema)) {
                required.add(component.getName());
            }
            properties.put(component.getName(), schema);
        }
        // A record may expose a computed value with @JsonProperty on a method.
        for (Method method : record.getDeclaredMethods()) {
            if (method.isAnnotationPresent(JsonProperty.class) && method.getParameterCount() == 0
                    && Modifier.isPublic(method.getModifiers()) && !properties.containsKey(method.getName())) {
                properties.put(method.getName(), schemaOf(method.getGenericReturnType(), bindings));
            }
        }
        Map<String, Object> schema = new LinkedHashMap<>();
        schema.put("type", "object");
        schema.put("properties", properties);
        if (!required.isEmpty()) {
            schema.put("required", required);
        }
        return schema;
    }

    /**
     * Bean Validation annotations declare no RECORD_COMPONENT target, so the
     * compiler propagates them to the backing field; that is where they are read.
     */
    private static AnnotatedElement constraintsOf(Class<?> record, RecordComponent component) {
        try {
            return record.getDeclaredField(component.getName());
        } catch (NoSuchFieldException e) {
            return component;
        }
    }

    /**
     * Copies the Bean Validation constraints into the schema and tells whether
     * the component is required.
     */
    private static boolean applyConstraints(AnnotatedElement element, Class<?> type, Map<String, Object> schema) {
        boolean required = type.isPrimitive();
        if (element.isAnnotationPresent(NotNull.class) || element.isAnnotationPresent(NotBlank.class)
                || element.isAnnotationPresent(NotEmpty.class)) {
            required = true;
        }
        if (element.isAnnotationPresent(NotBlank.class)) {
            schema.putIfAbsent("minLength", 1);
        }
        if (element.isAnnotationPresent(NotEmpty.class)) {
            schema.putIfAbsent(CharSequence.class.isAssignableFrom(type) ? "minLength" : "minItems", 1);
        }
        Size size = element.getAnnotation(Size.class);
        if (size != null) {
            boolean text = CharSequence.class.isAssignableFrom(type);
            if (size.min() > 0) {
                schema.put(text ? "minLength" : "minItems", size.min());
            }
            if (size.max() < Integer.MAX_VALUE) {
                schema.put(text ? "maxLength" : "maxItems", size.max());
            }
        }
        Min min = element.getAnnotation(Min.class);
        if (min != null) {
            schema.put("minimum", min.value());
        }
        Max max = element.getAnnotation(Max.class);
        if (max != null) {
            schema.put("maximum", max.value());
        }
        Pattern pattern = element.getAnnotation(Pattern.class);
        if (pattern != null) {
            schema.put("pattern", pattern.regexp());
        }
        if (element.isAnnotationPresent(Email.class)) {
            schema.put("format", "email");
        }
        return required;
    }

    /** RFC 7807 problem, as {@code RestExceptionHandler} writes it. */
    static Map<String, Object> problemDetail() {
        Map<String, Object> properties = new LinkedHashMap<>();
        properties.put("type", string("uri"));
        properties.put("title", string(null));
        properties.put("status", object(Map.of("type", "integer", "format", "int32")));
        properties.put("detail", string(null));
        properties.put("instance", string("uri"));
        properties.put("errors", object(Map.of("type", "object", "additionalProperties", string(null))));
        Map<String, Object> schema = new LinkedHashMap<>();
        schema.put("type", "object");
        schema.put("properties", properties);
        return schema;
    }

    static Map<String, Object> string(String format) {
        Map<String, Object> schema = new LinkedHashMap<>();
        schema.put("type", "string");
        if (format != null) {
            schema.put("format", format);
        }
        return schema;
    }

    private static Map<String, Object> array(Map<String, Object> items) {
        Map<String, Object> schema = new LinkedHashMap<>();
        schema.put("type", "array");
        schema.put("items", items);
        return schema;
    }

    private static Map<String, Object> nullable(Map<String, Object> inner) {
        Map<String, Object> schema = new LinkedHashMap<>(inner);
        schema.put("nullable", true);
        return schema;
    }

    private static Map<String, Object> object(Map<String, Object> entries) {
        Map<String, Object> schema = new LinkedHashMap<>();
        if (!entries.containsKey("$ref") && !entries.containsKey("type")) {
            schema.put("type", "object");
        }
        List<String> order = Arrays.asList("$ref", "type", "format", "enum", "items", "additionalProperties");
        for (String key : order) {
            if (entries.containsKey(key)) {
                schema.put(key, entries.get(key));
            }
        }
        entries.forEach(schema::putIfAbsent);
        return schema;
    }

    private static Map<String, Object> anything() {
        return new LinkedHashMap<>();
    }
}

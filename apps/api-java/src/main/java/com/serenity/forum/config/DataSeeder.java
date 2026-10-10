package com.serenity.forum.config;

import com.serenity.forum.category.Category;
import com.serenity.forum.category.CategoryRepository;
import com.serenity.forum.thread.CreateThreadRequest;
import com.serenity.forum.thread.ThreadDetailDto;
import com.serenity.forum.trophy.TrophyService;
import com.serenity.forum.user.ForumUser;
import com.serenity.forum.user.Role;
import com.serenity.forum.user.UserRepository;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.List;

/**
 * Seeds the board tree, the trophy catalogue and demo content on first start.
 */
@Component
public class DataSeeder implements ApplicationRunner {

    private final CategoryRepository categoryRepository;
    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final DemoForumWriter writer;
    private final TrophyService trophyService;
    private final AppProperties properties;
    private final DiscoverySeeder discovery;

    public DataSeeder(CategoryRepository categoryRepository, UserRepository userRepository,
            PasswordEncoder passwordEncoder, DemoForumWriter writer, TrophyService trophyService,
            AppProperties properties, DiscoverySeeder discovery) {
        this.categoryRepository = categoryRepository;
        this.userRepository = userRepository;
        this.passwordEncoder = passwordEncoder;
        this.writer = writer;
        this.trophyService = trophyService;
        this.properties = properties;
        this.discovery = discovery;
    }

    @Override
    @Transactional
    public void run(ApplicationArguments args) {
        trophyService.seedDefaultDefinitions();
        if (!properties.seedDemoData() || userRepository.count() > 0 || categoryRepository.count() > 0) {
            return;
        }
        seedBoards();
        seedMembers();
        seedPinnedThreads();
        seedConversations();
    }

    private void seedBoards() {
        Category official = group("official", "Comunicaciones oficiales",
                "Avisos y novedades publicadas por el equipo de Serenity.", 1);
        board("news", "Novedades y anuncios", "Anuncios importantes de la comunidad.", 1, official);
        board("changes", "Información y cambios", "Cambios en el foro, el equipo y la moderación.", 2, official);

        Category wellness = group("bienestar", "Salud y bienestar",
                "Espacios para cuidar tu salud mental con el apoyo de la comunidad.", 2);
        board("ansiedad", "Ansiedad y estrés", "Técnicas, experiencias y apoyo frente a la ansiedad.", 1, wellness);
        board("animo", "Ánimo y depresión", "Cómo te sientes hoy, sin juicios.", 2, wellness);
        board("autoestima", "Autoestima y autocuidado", "Tratarse bien a uno mismo, paso a paso.", 3, wellness);
        board("habitos", "Hábitos y sueño", "Descanso, rutinas y hábitos saludables.", 4, wellness);

        Category support = group("apoyo", "Apoyo entre iguales",
                "Comparte lo que te preocupa y encuentra comprensión.", 3);
        board("desahogo", "Desahogo", "Escribe lo que llevas dentro, aquí te escuchamos.", 1, support);
        board("relaciones", "Relaciones y familia", "Vínculos, límites y convivencia.", 2, support);
        board("estudios", "Estudios y trabajo", "Presión académica, laboral y conciliación.", 3, support);

        Category community = group("comunidad", "Comunidad",
                "Los rincones más ligeros y creativos de Serenity.", 4);
        board("presentaciones", "Presentaciones", "Cuéntanos quién eres si quieres.", 1, community);
        board("off-topic", "Off Topic", "Conversaciones variadas que nos sacan de la cabeza.", 2, community);
        board("juegos", "Juegos del foro", "Dinámicas y juegos para desconectar.", 3, community);
        board("creatividad", "Arte y creatividad", "Comparte tus creaciones: escritura, música, dibujo...", 4,
                community);

        Category help = group("ayuda", "Ayuda y soporte",
                "Documentación de la comunidad y sugerencias para mejorar el foro.", 5);
        board("guias", "Guías y recursos", "Guías de bienestar y líneas de ayuda oficiales.", 1, help);
        board("sugerencias", "Sugerencias", "Propón mejoras para la comunidad.", 2, help);
        board("normas", "Normas y avisos", "Las reglas que hacen de Serenity un lugar seguro.", 3, help);
    }

    private Category group(String slug, String name, String description, int position) {
        return board(slug, name, description, position, null);
    }

    private Category board(String slug, String name, String description, int position, Category parent) {
        Category category = new Category();
        category.setSlug(slug);
        category.setName(name);
        category.setDescription(description);
        category.setPosition(position);
        category.setParent(parent);
        return categoryRepository.save(category);
    }

    private void seedMembers() {
        member("admin", "admin@serenity.local", Role.ADMIN, "Administrador del foro.");
        member("EquipoSerenidad", "equipo@serenity.local", Role.STAFF,
                "Equipo de moderación de Serenity. Escuchamos siempre con respeto.");
        member("nube_tinta", "nube_tinta@serenity.local", Role.MEMBER, "Aprendiendo a respirar más despacio.")
                .setBirthDate(java.time.LocalDate.now().minusYears(27));
        member("apuntes_y_cafe", "apuntes_y_cafe@serenity.local", Role.MEMBER,
                "Estudiante, mucho café y demasiados exámenes.")
                .setBirthDate(java.time.LocalDate.now().plusDays(3).minusYears(21));
        member("piano_y_lluvia", "piano_y_lluvia@serenity.local", Role.MEMBER, "Me gusta escribir y escuchar.");
        member("paso_a_paso", "paso_a_paso@serenity.local", Role.MEMBER, "Un día cada vez.");
    }

    private ForumUser member(String username, String email, Role role, String bio) {
        ForumUser user = new ForumUser();
        user.setUsername(username);
        user.setEmail(email);
        user.setPasswordHash(passwordEncoder.encode("Serenidad2026"));
        user.setRole(role);
        user.setBio(bio);
        user.setCreatedAt(Instant.now().minusSeconds(86400L * (10 + username.length())));
        userRepository.save(user);
        return user;
    }

    private void seedPinnedThreads() {
        ThreadDetailDto rules = writer.createThread("normas", "admin", new CreateThreadRequest(
                "Normas de la comunidad — léelas antes de escribir",
                """
                Bienvenido y bienvenida a Serenity. Para que este sea un espacio seguro:
                1. Respeta siempre a los demás: sin juicios, burlas ni ataques.
                2. No des consejos médicos sustitutivos de un profesional; comparte experiencias.
                3. Cuida el lenguaje y la privacidad: nada de datos personales de terceros.
                4. Si sientes que vas a hacerte daño, abre la página de ayuda: tiene las líneas de tu país, \
                también por chat o mensaje si no puedes llamar. Si hay peligro inmediato, llama a emergencias.
                5. Los mensajes de promoción o spam se eliminan sin aviso.
                6. Serenity es una comunidad para personas de 16 años o más. Si tienes menos, la página de ayuda \
                tiene líneas pensadas para ti.
                Gracias por hacer de Serenity un lugar amable."""));
        discovery.dress(rules.id(), "AVISO", List.of("normas", "comunidad"));
        pin(rules);
        ThreadDetailDto help = writer.createThread("guias", "EquipoSerenidad", new CreateThreadRequest(
                "Recursos y líneas de ayuda (urgencias)",
                """
                Si estás pasando por un mal momento intenso, no estás solo. La página de ayuda del foro \
                muestra las líneas del país que elijas (España, México, Argentina, Chile, Colombia, Perú, \
                Estados Unidos y un directorio internacional), con su número de emergencias y, donde existe, \
                una vía por chat o mensaje para quien no puede llamar.
                En España:
                - Emergencias: 112
                - Línea de atención a la conducta suicida: 024 (gratuita, 24h; también por chat y en lengua de signos)
                - Teléfono de la Esperanza: 717 003 717
                - Chat de apoyo: https://www.telefonodelaesperanza.es
                Pedir ayuda es un acto de valentía. Guarda este hilo en tus favoritos."""));
        discovery.dress(help.id(), "EMERGENCIA", List.of("ayuda", "crisis"));
        pin(help);
        ThreadDetailDto intro = writer.createThread("presentaciones", "admin", new CreateThreadRequest(
                "¡Preséntate aquí!",
                "Cuéntanos cómo te llamas (o un apodo), qué te trae por Serenity y algo que te haga "
                        + "sonreír. Recuerda que no hace falta dar datos personales."));
        discovery.dress(intro.id(), null, List.of("comunidad"));
        pin(intro);
    }

    private void pin(ThreadDetailDto thread) {
        writer.pinThread(thread.id());
    }

    private void seedConversations() {
        Long breathing = writer.createThread("ansiedad", "EquipoSerenidad", new CreateThreadRequest(
                "Técnica 4-7-8 para calmar la respiración",
                """
                La respiración 4-7-8 ayuda a bajar la activación del sistema nervioso:
                inhala por la nariz contando hasta 4, retén el aire hasta 7 y exhala por la boca hasta 8.
                Repítela cuatro veces. A mí me gusta practicarla antes de dormir; ¿la habéis probado?"""))
                .id();
        replyAndLike(breathing, "nube_tinta",
                "La he usado esta semana en el metro y me ha ayudado muchísimo. Gracias.");
        replyAndLike(breathing, "paso_a_paso", "Yo la combino con música lenta, funciona muy bien.");
        discovery.dress(breathing, "GUIA", List.of("respiración", "ansiedad"));

        Long coffee = writer.createThread("habitos", "nube_tinta", new CreateThreadRequest(
                "Mi primera semana sin café por las tardes",
                """
                Llevo siete días sustituyendo el café de media tarde por infusión y la diferencia al dormir
                es enorme. El primer día fue horrible (dolor de cabeza incluido), pero luego mejoró.
                ¿Alguien más ha intentado bajar la cafeína?"""))
                .id();
        replyAndLike(coffee, "apuntes_y_cafe", "Yo bajé de 4 cafés a 1 y duermo como un bebé. Ánimo con ello.");
        replyAndLike(coffee, "piano_y_lluvia", "Gracias por la motivación, lo intento esta semana.");
        discovery.dress(coffee, "EXITO", List.of("hábitos", "cafeína", "sueño"));

        Long venting = writer.createThread("desahogo", "apuntes_y_cafe", new CreateThreadRequest(
                "Semana difícil con los exámenes, gracias por estar",
                """
                Solo quería escribirlo: llevo días durmiendo poco y hoy he llorado delante de los apuntes.
                No busco soluciones, solo decirla en voz alta me alivia. Gracias por este sitio.""")).id();
        discovery.dress(venting, "APOYO", List.of("exámenes", "estrés"));
        Long music = writer.createThread("off-topic", "piano_y_lluvia", new CreateThreadRequest(
                "¿Qué música escucháis para relajaros?",
                "Yo tengo una lista de piano y lluvia. Recomiendo canciones si queréis compartirlas. "
                        + "He abierto una encuesta para ver qué funciona mejor.")).id();
        writer.seedPoll(music, "¿Qué te ayuda más a relajarte?",
                List.of("Piano suave", "Ruido blanco o lluvia", "Lo-fi / instrumental", "Silencio total"),
                List.of("nube_tinta", "apuntes_y_cafe", "paso_a_paso", "EquipoSerenidad"));
        discovery.dress(music, "DUDA", List.of("música", "relajación"));
        writer.seedConversation("EquipoSerenidad", List.of("nube_tinta"), "Tu primera semana en Serenity",
                List.of(
                        new String[]{"EquipoSerenidad",
                                "¡Hola, nube_tinta! Vi tu hilo sobre el café y quería darte la enhorabuena "
                                + "por tu constancia. ¿Cómo te sientes estas primeras semanas?"},
                        new String[]{"nube_tinta", "¡Gracias! Aún me cuesta por las tardes, pero dormir mejor "
                                + "me está ayudando muchísimo a seguir."},
                        new String[]{"EquipoSerenidad", "Me alegra leerlo. Recuerda que aquí estamos para apoyarnos; "
                                + "si un día lo ves negro, escribe por aquí o en el hilo de desahogo."}));
        writer.seedBookmark(breathing, "nube_tinta");
        writer.seedBookmark(coffee, "piano_y_lluvia");
        writer.seedBookmark(music, "nube_tinta");
        Long apoyo = writer.seedWallPost("nube_tinta", "apuntes_y_cafe",
                "¡Eh, nube_tinta! Pasaba a dejarte ánimo en tu muro. Sigue con la infusión, que funciona.").id();
        writer.likeWallPost(apoyo, "EquipoSerenidad");
        writer.seedWallPost("nube_tinta", "EquipoSerenidad",
                "Gracias por compartir tanto en el foro: tu constancia anima a más gente de la que imaginas.");
        writer.seedWallPost("apuntes_y_cafe", "piano_y_lluvia",
                "¡Bien visto lo de los pomodoros! Los probaré esta semana.");
        Long focus = writer.createThread("estudios", "paso_a_paso", new CreateThreadRequest(
                "Técnicas de concentración que os funcionen",
                "Los pomodoros de 25 minutos me van bien, pero a los 3 bloques me disperso. "
                        + "¿Cómo aguantáis sesiones largas de estudio?")).id();
        discovery.dress(focus, "DUDA", List.of("estudio", "concentración"));
        discovery.edit(breathing, "EquipoSerenidad",
                """
                La respiración 4-7-8 ayuda a bajar la activación del sistema nervioso:
                inhala por la nariz contando hasta 4, retén el aire hasta 7 y exhala por la boca hasta 8.
                Repítela cuatro veces seguidas, siempre sentada y sin forzar. A mí me gusta practicarla antes
                de dormir; ¿la habéis probado? Actualizo el hilo con el consejo de practicarla sentada.""",
                "Añadido el recordatorio de practicarla sentada");
    }

    private void replyAndLike(Long threadId, String username, String content) {
        if (threadId == null) {
            return;
        }
        writer.reply(threadId, username, content);
        writer.likeFirstPost(threadId, username);
    }

}

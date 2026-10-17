package com.serenity.forum.auth;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * The rule and its two reasons: a shape that is too weak, and a password that
 * carries the account's own name or address —the first thing anybody types
 * against a stolen account, and the reason the rule is not only about length.
 */
class PasswordPolicyTest {

    @Test
    void acceptsTheShapeOfTheRule() {
        assertThat(PasswordPolicy.valid("Calma2026serena")).isTrue();
        assertThat(PasswordPolicy.problem("Calma2026serena", "nube_tinta", "nube@prueba.local")).isEmpty();
    }

    @Test
    void refusesWhatTheShapeDoesNotCover() {
        assertThat(PasswordPolicy.valid("cortA1")).as("menos de diez").isFalse();
        assertThat(PasswordPolicy.valid("todominusculas1")).as("sin mayúscula").isFalse();
        assertThat(PasswordPolicy.valid("TODOMAYUSCULAS1")).as("sin minúscula").isFalse();
        assertThat(PasswordPolicy.valid("SinNumerosAqui")).as("sin dígito").isFalse();
        assertThat(PasswordPolicy.valid(null)).as("ausente").isFalse();
        assertThat(PasswordPolicy.valid("A1" + "x".repeat(71))).as("por encima de los 72 de BCrypt").isFalse();
    }

    @Test
    void aWeakShapeIsSaidWithTheWholeRule() {
        assertThat(PasswordPolicy.problem("cortA1", "nube_tinta", "nube@prueba.local"))
                .contains(PasswordPolicy.RULE);
    }

    @Test
    void refusesAPasswordCarryingTheAccountName() {
        assertThat(PasswordPolicy.problem("NubeTinta2026", "nube_tinta", "otra@prueba.local"))
                .contains(PasswordPolicy.CARRIES_IDENTITY);
        assertThat(PasswordPolicy.problem("nube_tinta2026X", "nube_tinta", "otra@prueba.local"))
                .contains(PasswordPolicy.CARRIES_IDENTITY);
    }

    @Test
    void refusesAPasswordCarryingTheAddress() {
        assertThat(PasswordPolicy.problem("Apuntesycafe2026X", "otra", "apuntes_y_cafe@prueba.local"))
                .contains(PasswordPolicy.CARRIES_IDENTITY);
        assertThat(PasswordPolicy.problem("Apuntesycafe2026X", "otra", "apuntesycafe@prueba.local"))
                .as("la parte local, sin el dominio, también cuenta")
                .contains(PasswordPolicy.CARRIES_IDENTITY);
    }

    @Test
    void refusesTheNameWhenTheUsernameCarriesADigit() {
        // "ana_cardenal_1" y "Anacardenal2026" comparten once letras seguidas: el
        // dígito del final del nombre no lo convierte en otra contraseña.
        assertThat(PasswordPolicy.problem("Anacardenal2026", "ana_cardenal_1", "otra@prueba.local"))
                .contains(PasswordPolicy.CARRIES_IDENTITY);
    }

    @Test
    void refusesAPasswordBuiltOutOfThePiecesOfTheAddress() {
        // Las dos palabras del correo, en otro orden: quien robe la cuenta las
        // probará juntas, aunque no aparezcan tal cual.
        assertThat(PasswordPolicy.problem("Cafe2026apuntes", "otra", "apuntesycafe@prueba.local"))
                .contains(PasswordPolicy.CARRIES_IDENTITY);
    }

    @Test
    void shortNamesAreNotASignal() {
        // Three letters fit inside too many ordinary words: "ana" must not
        // refuse "Banana2026serena", and "ana@…" must not either.
        assertThat(PasswordPolicy.problem("Banana2026serena", "ana", "ana@prueba.local")).isEmpty();
        assertThat(PasswordPolicy.problem("Banana2026serena", "ana_luz", "otra@prueba.local"))
                .as("cuatro letras compartidas tampoco")
                .isEmpty();
    }

    @Test
    void aCoincidentalRunOfFourLettersIsAccepted() {
        // "elena_navarro" y "Navidad" se cruzan en "navi" y nada más: la
        // contraseña no lleva el nombre, se le parece en cuatro letras.
        assertThat(PasswordPolicy.problem("Navidad2026serena", "elena_navarro", "otra@prueba.local")).isEmpty();
    }

    @Test
    void anOrdinaryPasswordThatHappensToRhymeIsAccepted() {
        assertThat(PasswordPolicy.problem("Serena2026calma", "nube_tinta", "nube@prueba.local")).isEmpty();
    }

    @Test
    void aPasswordEverybodyTriesFirstIsRefusedEvenWhenItsShapeHolds() {
        assertThat(PasswordPolicy.commonListSize()).isGreaterThan(10_000);
        // Shape rule satisfied (upper, lower, digit, ten characters): without
        // the list these would pass.
        assertThat(PasswordPolicy.common("Password123")).as("entrada literal, en otra caja").isTrue();
        assertThat(PasswordPolicy.common("Password2026!")).as("palabra común decorada con año y símbolo").isTrue();
        assertThat(PasswordPolicy.common("!!Iloveyou2026")).as("decoración por delante y por detrás").isTrue();
        assertThat(PasswordPolicy.problem("Password2026", "nube_tinta", "nube@prueba.local"))
                .contains(PasswordPolicy.TOO_COMMON);
        assertThat(PasswordPolicy.common("Calma2026serena")).isFalse();
        assertThat(PasswordPolicy.common("Serenidad2026")).isFalse();
    }

    @Test
    void theIdentityRuleStillComesBeforeTheList() {
        // Both apply; the one about the member's own name is the one worth saying.
        assertThat(PasswordPolicy.problem("Password2026", "password", "otra@prueba.local"))
                .contains(PasswordPolicy.CARRIES_IDENTITY);
    }
}

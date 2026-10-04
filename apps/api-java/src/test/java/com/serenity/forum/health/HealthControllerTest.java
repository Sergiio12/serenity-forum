package com.serenity.forum.health;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.boot.info.BuildProperties;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/**
 * The public health contract stays useful both inside a packaged jar and from
 * an IDE/test classpath where Spring Boot has no build-info resource.
 */
class HealthControllerTest {

    @Test
    void reportsThePackagedVersionWhenBuildMetadataExists() {
        BuildProperties build = mock(BuildProperties.class);
        when(build.getVersion()).thenReturn("2.76.0");
        ObjectProvider<BuildProperties> provider = mock(ObjectProvider.class);
        when(provider.getIfAvailable()).thenReturn(build);

        HealthResponse response = new HealthController(provider).health();

        assertThat(response).isEqualTo(new HealthResponse("UP", "2.76.0"));
    }

    @Test
    void fallsBackToDevWhenRunningWithoutBuildMetadata() {
        ObjectProvider<BuildProperties> provider = mock(ObjectProvider.class);
        when(provider.getIfAvailable()).thenReturn(null);

        HealthResponse response = new HealthController(provider).health();

        assertThat(response).isEqualTo(new HealthResponse("UP", "dev"));
    }
}

package com.serenity.forum.health;

import java.sql.Connection;
import java.sql.SQLException;
import javax.sql.DataSource;

import org.junit.jupiter.api.Test;
import com.serenity.forum.common.ApplicationVersion;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.boot.info.BuildProperties;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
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

        HealthResponse response = controller(provider, mock(DataSource.class)).health();

        assertThat(response).isEqualTo(new HealthResponse("UP", "2.76.0"));
    }

    @Test
    void fallsBackToDevWhenRunningWithoutBuildMetadata() {
        ObjectProvider<BuildProperties> provider = mock(ObjectProvider.class);
        when(provider.getIfAvailable()).thenReturn(null);

        HealthResponse response = controller(provider, mock(DataSource.class)).health();

        assertThat(response).isEqualTo(new HealthResponse("UP", "dev"));
    }

    @Test
    void reportsReadyWhenTheDatabaseAcceptsAConnection() throws Exception {
        ObjectProvider<BuildProperties> provider = mock(ObjectProvider.class);
        DataSource dataSource = mock(DataSource.class);
        Connection connection = mock(Connection.class);
        when(provider.getIfAvailable()).thenReturn(null);
        when(dataSource.getConnection()).thenReturn(connection);
        when(connection.isValid(2)).thenReturn(true);

        var response = controller(provider, dataSource).readiness();

        assertThat(response.getStatusCode().value()).isEqualTo(200);
        assertThat(response.getBody()).isEqualTo(new HealthResponse("READY", "dev"));
        verify(connection).close();
    }

    @Test
    void reportsUnavailableWithoutLeakingTheDriverFailure() throws Exception {
        ObjectProvider<BuildProperties> provider = mock(ObjectProvider.class);
        DataSource dataSource = mock(DataSource.class);
        when(provider.getIfAvailable()).thenReturn(null);
        when(dataSource.getConnection()).thenThrow(new SQLException("jdbc secret"));

        var response = controller(provider, dataSource).readiness();

        assertThat(response.getStatusCode().value()).isEqualTo(503);
        assertThat(response.getBody()).isEqualTo(new HealthResponse("DOWN", "dev"));
    }

    private static HealthController controller(ObjectProvider<BuildProperties> provider, DataSource dataSource) {
        return new HealthController(new ApplicationVersion(provider), dataSource);
    }
}

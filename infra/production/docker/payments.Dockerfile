# Build from the repo root:  docker build -f infra/production/docker/payments.Dockerfile --target payments -t medigrant-payments .
#
# Two stages: a JDK build stage that makes the jar, then a smaller JRE runtime stage. This is a Java service, so it does not
# use the Node base images the other Dockerfiles use.

# Build stage: the Maven wrapper downloads Maven and the dependencies, then packages one runnable jar.
FROM eclipse-temurin:21-jdk-alpine AS build
WORKDIR /src
# Only the payments service's source is copied, so changes elsewhere in the repo do not invalidate this build.
COPY apps/services/payments/ ./
# -DskipTests: the tests run in CI, not inside the image build. Copies the jar to a fixed path for the next stage.
RUN chmod +x mvnw && ./mvnw -q -DskipTests package && cp target/payments-*.jar /payments.jar

# Runtime image: the jar and a Java runtime. The prod profile makes the service refuse to start unless Stripe, the
# internal key, and both queues are configured. It serves HTTP on 3003, which only the API and Stripe can reach.
FROM eclipse-temurin:21-jre-alpine AS payments
ENV SPRING_PROFILES_ACTIVE=prod
WORKDIR /app
COPY --from=build /payments.jar ./payments.jar
# Runs as user 1000, not root.
USER 1000
EXPOSE 3003
ENTRYPOINT ["java", "-jar", "/app/payments.jar"]

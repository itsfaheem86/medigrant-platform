# Build from the repo root:  docker build -f infra/production/docker/payments.Dockerfile --target payments -t medigrant-payments .

# Build stage: the Maven wrapper downloads Maven and the dependencies, then packages one runnable jar.
FROM eclipse-temurin:21-jdk-alpine AS build
WORKDIR /src
COPY apps/services/payments/ ./
RUN chmod +x mvnw && ./mvnw -q -DskipTests package && cp target/payments-*.jar /payments.jar

# Runtime image: the jar and a Java runtime. The prod profile makes the service refuse to start unless Stripe, the
# internal key, and both queues are configured. It serves HTTP on 3003, which only the API and Stripe can reach.
FROM eclipse-temurin:21-jre-alpine AS payments
ENV SPRING_PROFILES_ACTIVE=prod
WORKDIR /app
COPY --from=build /payments.jar ./payments.jar
USER 1000
EXPOSE 3003
ENTRYPOINT ["java", "-jar", "/app/payments.jar"]

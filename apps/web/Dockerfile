FROM node:22-alpine AS build
WORKDIR /app
COPY apps/web/package*.json ./
RUN npm ci
COPY apps/web/ ./
ARG VITE_API_URL=
# Shows the sign-up links. The API keeps registration closed unless it is also enabled there.
ARG VITE_REGISTRATION_ENABLED=false
ENV VITE_API_URL=$VITE_API_URL VITE_REGISTRATION_ENABLED=$VITE_REGISTRATION_ENABLED
RUN npm run build

FROM ghcr.io/nginx/nginx-unprivileged:1.30.7-alpine@sha256:0c53a1f2890c3526bfd201440f0fd3970e5b78f80630f58284aad0d34b5ec7bd
USER root
RUN apk upgrade --no-cache
USER 101
COPY apps/web/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 8080

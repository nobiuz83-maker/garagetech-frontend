# syntax=docker/dockerfile:1
ARG NODE_IMAGE=node:24.22.3-bookworm-slim
ARG NGINX_IMAGE=nginx:1.30.6-alpine
FROM ${NODE_IMAGE} AS dependencies
WORKDIR /app
RUN chown node:node /app
USER node
COPY --chown=node:node package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

FROM dependencies AS development
COPY --chown=node:node . .
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s --start-period=20s CMD node -e "fetch('http://127.0.0.1:8080/').then(response => process.exit(response.ok ? 0 : 1)).catch(() => process.exit(1))"
CMD ["npm", "run", "dev", "--", "--host", "0.0.0.0", "--port", "8080", "--strictPort"]

FROM dependencies AS build
ARG VITE_API_BASE_URL=http://localhost:8080
ARG VITE_CLIENT_DATA_SOURCE=api
ARG VITE_APPOINTMENT_DATA_SOURCE=local
ARG VITE_GEOAPIFY_API_KEY=
ENV VITE_API_BASE_URL=${VITE_API_BASE_URL} VITE_CLIENT_DATA_SOURCE=${VITE_CLIENT_DATA_SOURCE} VITE_APPOINTMENT_DATA_SOURCE=${VITE_APPOINTMENT_DATA_SOURCE} VITE_GEOAPIFY_API_KEY=${VITE_GEOAPIFY_API_KEY}
COPY --chown=node:node . .
RUN npm run build

FROM ${NGINX_IMAGE} AS production
COPY docker/nginx.conf /etc/nginx/nginx.conf
COPY docker/frontend.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
USER nginx
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s CMD wget -q -O /dev/null http://127.0.0.1:8080/frontend-health || exit 1
ENTRYPOINT ["nginx", "-g", "daemon off;"]

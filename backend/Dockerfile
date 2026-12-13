# Put this file in D:\Mozone\backend\Dockerfile
# Builds the Laravel API with PHP 8.3, Apache and the MongoDB PHP extension (the part shared hosting usually lacks).
# Works on any host that runs Docker containers (Render, Railway, Fly.io, a VPS with Docker, ...).

FROM php:8.3-apache

RUN apt-get update && apt-get install -y --no-install-recommends git unzip libssl-dev pkg-config libzip-dev \
    && pecl install mongodb \
    && docker-php-ext-enable mongodb \
    && docker-php-ext-install zip \
    && a2enmod rewrite headers \
    && rm -rf /var/lib/apt/lists/*

COPY --from=composer:2 /usr/bin/composer /usr/bin/composer

# Laravel serves from the public folder
ENV APACHE_DOCUMENT_ROOT=/var/www/html/public
RUN sed -ri -e 's!/var/www/html!${APACHE_DOCUMENT_ROOT}!g' /etc/apache2/sites-available/*.conf /etc/apache2/apache2.conf /etc/apache2/conf-available/*.conf

WORKDIR /var/www/html

# dependencies first, so they are cached between builds
COPY composer.json composer.lock ./
RUN composer install --no-dev --no-interaction --no-progress --no-scripts --prefer-dist

COPY . .
RUN composer dump-autoload --optimize --no-dev --no-scripts \
    && mkdir -p storage/framework/cache storage/framework/sessions storage/framework/views storage/logs bootstrap/cache \
    && chown -R www-data:www-data storage bootstrap/cache

# Hosts such as Render tell the container which port to use through $PORT (default 80).
CMD ["sh", "-c", "sed -ri \"s/Listen 80/Listen ${PORT:-80}/\" /etc/apache2/ports.conf && sed -ri \"s/<VirtualHost \\*:80>/<VirtualHost *:${PORT:-80}>/\" /etc/apache2/sites-available/000-default.conf && (php artisan package:discover --ansi; php artisan config:cache; exec apache2-foreground)"]

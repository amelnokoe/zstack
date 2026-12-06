<?php
/**
 * Plugin Name: ZStack One-click Admin
 * Description: Secure, local-only, single-use administrator login handoff for ZStack.
 * Version: 1.0.0
 */
if (!defined('ABSPATH')) { exit; }

add_action('init', static function (): void {
    if (!isset($_GET['zstack_login']) || !is_string($_GET['zstack_login'])) {
        return;
    }
    $raw = wp_unslash($_GET['zstack_login']);
    if (strlen($raw) > 2048 || substr_count($raw, '.') !== 1) {
        status_header(400);
        exit('Invalid ZStack login request.');
    }
    [$encoded, $providedSignature] = explode('.', $raw, 2);
    $secretPath = dirname(ABSPATH) . DIRECTORY_SEPARATOR . '.zstack-secrets' . DIRECTORY_SEPARATOR . basename(rtrim(ABSPATH, '/\\')) . '.key';
    if (!is_file($secretPath) || !is_readable($secretPath)) {
        status_header(503);
        exit('ZStack one-click admin is not configured.');
    }
    $secret = trim((string) file_get_contents($secretPath));
    if (!preg_match('/^[a-f0-9]{64}$/i', $secret)) {
        status_header(503);
        exit('ZStack one-click admin security key is invalid.');
    }
    $expectedSignature = rtrim(strtr(base64_encode(hash_hmac('sha256', $encoded, $secret, true)), '+/', '-_'), '=');
    if (!hash_equals($expectedSignature, $providedSignature)) {
        status_header(403);
        exit('ZStack login signature is invalid.');
    }
    $json = base64_decode(strtr($encoded, '-_', '+/'), true);
    $payload = is_string($json) ? json_decode($json, true) : null;
    if (!is_array($payload) || empty($payload['uid']) || empty($payload['nonce']) || empty($payload['exp'])) {
        status_header(400);
        exit('ZStack login token is malformed.');
    }
    $userId = (int) $payload['uid'];
    $expires = (int) $payload['exp'];
    $nonce = (string) $payload['nonce'];
    if ($expires < time() || $expires > time() + 120 || !preg_match('/^[a-f0-9]{48}$/i', $nonce)) {
        status_header(403);
        exit('ZStack login token has expired or is invalid.');
    }
    $user = get_user_by('id', $userId);
    if (!$user || !user_can($user, 'manage_options')) {
        status_header(403);
        exit('The selected WordPress account is not an administrator.');
    }
    $nonceKey = 'zstack_login_' . hash('sha256', $nonce);
    if (get_transient($nonceKey)) {
        status_header(403);
        exit('This ZStack login link has already been used.');
    }
    set_transient($nonceKey, 1, 180);
    nocache_headers();
    if (!headers_sent()) { header('Referrer-Policy: no-referrer'); }
    wp_set_current_user($userId);
    wp_set_auth_cookie($userId, false, is_ssl());
    wp_safe_redirect(admin_url());
    exit;
}, 1);

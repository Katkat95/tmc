#version 450
// Balanced Octopath-inspired HD-2D presentation shader (SDL_GPU Vulkan).
//
// Designed to preserve The Minish Cap's original pixel-art readability and
// calibrated palette WITHOUT blowing out roofs, dirt paths, or dialogue text:
//   - Gentle storybook color grading (slightly richer shadows, calmer yellows/greens)
//   - Subtle warm-highlight / cool-shadow split toning
//   - Very selective bloom (only genuine bright glints above luma 0.86)
//   - Mild vignette + gentle diorama focus band (gameplay only)
//   - Subtle animated golden motes over sunlit areas (gameplay only)

layout(set = 2, binding = 0) uniform sampler2D uSource;
layout(set = 3, binding = 0) uniform FragParams {
    vec2 uViewportSize;
    vec2 uExtra; // x = elapsed time (seconds), y = mode (0 = gameplay, 1 = menu/title)
} params;

layout(location = 0) in  vec2 vTexCoord;
layout(location = 0) out vec4 oColor;

float luma(vec3 c) {
    return dot(c, vec3(0.2126, 0.7152, 0.0722));
}

// Strict highlight extraction so dirt, straw roofs, and UI stay completely clean.
vec3 bloomExtract(vec3 c) {
    float l = luma(c);
    float w = smoothstep(0.86, 0.99, l);
    return c * (w * w) * vec3(1.04, 1.00, 0.92);
}

float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
}

float dustLayer(vec2 uv, float t, float scale, float speed) {
    vec2 p = uv * scale;
    p.x += sin(t * 0.22 + p.y * 0.5) * 0.30;
    p.y -= t * speed;
    vec2 id = floor(p);
    vec2 f = fract(p) - 0.5;
    float h = hash21(id);
    if (h < 0.92)
        return 0.0;
    vec2 offset = vec2(hash21(id + 13.7), hash21(id + 29.3)) - 0.5;
    float d = length(f - offset * 0.45);
    float twinkle = 0.50 + 0.50 * sin(t * 1.6 + h * 40.0);
    return smoothstep(0.14, 0.0, d) * twinkle;
}

void main() {
    vec2 uv = vTexCoord;
    vec2 invSrc = 1.0 / vec2(textureSize(uSource, 0));
    float t = params.uExtra.x;
    bool isGameplay = (params.uExtra.y < 0.5);

    vec3 base = texture(uSource, uv).rgb;

    // 1. Subtle tilt-shift blur on the extreme top/bottom 14% edges during gameplay only.
    float edgeDist = abs(uv.y - 0.5) * 2.0;
    float dof = isGameplay ? smoothstep(0.72, 1.0, edgeDist) : 0.0;
    vec3 col = base;
    if (dof > 0.001) {
        vec2 stepUv = invSrc * (0.9 + 1.4 * dof);
        vec3 b = base * 0.30;
        b += texture(uSource, uv + vec2( stepUv.x, 0.0)).rgb * 0.14;
        b += texture(uSource, uv + vec2(-stepUv.x, 0.0)).rgb * 0.14;
        b += texture(uSource, uv + vec2(0.0,  stepUv.y)).rgb * 0.14;
        b += texture(uSource, uv + vec2(0.0, -stepUv.y)).rgb * 0.14;
        b += texture(uSource, uv + vec2( stepUv.x,  stepUv.y)).rgb * 0.035;
        b += texture(uSource, uv + vec2(-stepUv.x,  stepUv.y)).rgb * 0.035;
        b += texture(uSource, uv + vec2( stepUv.x, -stepUv.y)).rgb * 0.035;
        b += texture(uSource, uv + vec2(-stepUv.x, -stepUv.y)).rgb * 0.035;
        col = mix(base, b, dof * 0.45);
    }

    // 2. Very selective bloom (only crisp bright highlights > 0.86 luma).
    vec2 r = invSrc * 3.0;
    vec3 bloom = vec3(0.0);
    const vec2 dirs[8] = vec2[8](
        vec2( 1.0,  0.0), vec2(-1.0,  0.0), vec2( 0.0,  1.0), vec2( 0.0, -1.0),
        vec2( 0.707,  0.707), vec2(-0.707,  0.707), vec2( 0.707, -0.707), vec2(-0.707, -0.707)
    );
    for (int i = 0; i < 8; i++) {
        bloom += bloomExtract(texture(uSource, uv + dirs[i] * r).rgb);
    }
    col += (bloom * (1.0 / 8.0)) * 0.12;

    // 3. Octopath-style calmer, richer storybook grading (no blowout!).
    float l = luma(col);
    // Slightly soften raw GBA neon saturation for a warm painterly feel.
    col = mix(vec3(l), col, 0.88);
    // Gentle cool shadows / warm cream highlights.
    vec3 shadowTint = vec3(0.94, 0.96, 1.03);
    vec3 highTint   = vec3(1.03, 0.99, 0.92);
    col *= mix(shadowTint, highTint, smoothstep(0.15, 0.85, l));
    // Gentle brightness pull-down so outdoor sunlit scenes stay rich and grounded.
    col *= 0.96;

    // 4. Subtle animated golden dust motes in gameplay.
    if (isGameplay) {
        float aspect = params.uViewportSize.x / max(params.uViewportSize.y, 1.0);
        vec2 duv = vec2(uv.x * aspect, uv.y);
        float dust = dustLayer(duv, t, 14.0, 0.035) * 0.65 + dustLayer(duv + 0.37, t, 22.0, 0.02) * 0.35;
        float sunMask = smoothstep(0.18, 0.70, l);
        col += vec3(1.0, 0.92, 0.70) * (dust * sunMask * 0.10);
    }

    // 5. Soft radial cinema vignette.
    vec2 cd = (uv - 0.5) * vec2(1.08, 1.0);
    float vig = 1.0 - smoothstep(0.22, 0.78, dot(cd, cd)) * 0.26;
    col *= vig;

    oColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}

shader_type spatial;
render_mode diffuse_burley;
#include "noise.gdshaderinc"
// Meer und Seen. Der Abstand zum Ufer kommt aus einer Karte, deshalb geht es ohne Durchsicht und ohne Tiefenbild
uniform sampler2D ufer : filter_linear, repeat_disable;
uniform float wide = 48.0;
uniform vec3 flach = vec3(0.56, 0.94, 0.87);
uniform vec3 mitte = vec3(0.22, 0.70, 0.85);
uniform vec3 tief = vec3(0.12, 0.53, 0.74);
uniform int seen = 0;
uniform vec4 see[6];
varying vec3 w;
void vertex() {
	if (seen == 0) {
		VERTEX.y += sin(TIME * 1.1) * 0.025;
	}
	w = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
}
void fragment() {
	float a = texture(noise_tex, w.xz * 0.075 + vec2(TIME * 0.010, TIME * 0.007)).r;
	float b = texture(noise_tex, w.zx * 0.12 - vec2(TIME * 0.012, TIME * -0.009)).r;
	float d;
	if (seen > 0) {
		float k = 9.0;
		for (int i = 0; i < seen; i++) {
			k = min(k, length((w.xz - see[i].xy) / see[i].zw));
		}
		if (k > 1.32) {
			discard;
		}
		d = 1.0 + (1.10 - k) * 0.55;
	} else {
		vec2 uv = w.xz / wide + 0.5;
		vec2 in_ = step(vec2(0.0), uv) * step(uv, vec2(1.0));
		d = mix(1.6, 0.8 + 0.8 * texture(ufer, uv).r, in_.x * in_.y);
	}
	d += (a - 0.5) * 0.05;
	vec3 col = mix(flach, mitte, smoothstep(1.02, 1.17, d));
	col = mix(col, tief, smoothstep(1.16, 1.48, d));
	col *= 0.93 + 0.14 * smoothstep(0.35, 0.65, a);
	float net = smoothstep(0.03, 0.0, abs(a - b));
	col += net * (0.10 + 0.12 * smoothstep(1.3, 1.0, d));
	float beat = d - 1.012 - 0.012 * sin(TIME * 1.3 + a * 9.0);
	float foam = smoothstep(0.022, 0.0, beat + (b - 0.5) * 0.05) + 0.45 * smoothstep(0.010, 0.0, abs(beat - 0.06 + (a - 0.5) * 0.10));
	foam = clamp(foam, 0.0, 1.0) * 0.85;
	col = mix(col, vec3(1.0), foam);
	ALBEDO = lin(col) * cloud(w.xz);
	NORMAL = normalize((VIEW_MATRIX * vec4(normalize(vec3((a - 0.5) * 0.4, 1.0, (b - 0.5) * 0.4)), 0.0)).xyz);
	ROUGHNESS = mix(0.42, 0.9, foam);
	SPECULAR = 0.35;
}

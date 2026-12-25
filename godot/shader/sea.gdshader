shader_type spatial;
render_mode diffuse_burley;
#include "noise.gdshaderinc"
// Kaltes Meer rund um die Scholle: Wellen, Lichtnetze und Schaum an der Kante. Kommt ohne Tiefenbild aus
uniform float edge = 5.0;
varying vec3 w;
void vertex() { w = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz; }
void fragment() {
	float a = texture(noise_tex, w.xz * 0.085 + vec2(TIME * 0.012, TIME * 0.008)).r;
	float b = texture(noise_tex, w.zx * 0.13 - vec2(TIME * 0.014, TIME * -0.01)).r;
	float d = length(w.xz) - edge - 0.07 * sin(atan(w.x, w.z) * 5.0);
	vec3 col = mix(vec3(0.05, 0.36, 0.58), vec3(0.10, 0.52, 0.72), smoothstep(0.35, 0.65, a));
	// Türkis schimmert das Eis unter Wasser durch
	col = mix(col, vec3(0.42, 0.86, 0.92), smoothstep(1.5, 0.0, d) * 0.75);
	float net = smoothstep(0.035, 0.0, abs(a - b));
	col += net * vec3(0.16, 0.22, 0.24);
	float beat = d - 0.16 - 0.07 * sin(TIME * 1.6 + a * 9.0);
	float foam = smoothstep(0.10, 0.0, beat + (b - 0.5) * 0.35) + 0.5 * smoothstep(0.05, 0.0, abs(beat - 0.42 + (a - 0.5) * 0.7));
	col = mix(col, vec3(1.0), clamp(foam, 0.0, 1.0) * 0.85);
	ALBEDO = lin(col);
	vec3 nn = normalize(vec3((a - 0.5) * 0.7, 1.0, (b - 0.5) * 0.7));
	NORMAL = normalize((VIEW_MATRIX * vec4(nn, 0.0)).xyz);
	ROUGHNESS = mix(0.16, 0.8, clamp(foam, 0.0, 1.0));
	SPECULAR = 0.5;
}

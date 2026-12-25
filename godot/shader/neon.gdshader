shader_type spatial;
render_mode unshaded, cull_back;
// Leuchtstreifen: blitzt dort auf, wo etwas aufprallt. hit = (x, z, seit wann, wie stark)
uniform vec3 tint : source_color = vec3(1.0);
uniform vec4 hits[4];
uniform float all = 0.0;
varying vec3 w;
void vertex() { w = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz; }
void fragment() {
	float e = 0.75 + all * 1.6;
	for (int i = 0; i < 4; i++) {
		vec2 d = w.xz - hits[i].xy;
		e += exp(-dot(d, d) * (1.2 + 5.0 * exp(-hits[i].z * 6.0))) * exp(-hits[i].z * 5.0) * hits[i].w;
	}
	ALBEDO = mix(tint, vec3(1.0), clamp((e - 1.2) * 0.35, 0.0, 0.8)) * e;
}

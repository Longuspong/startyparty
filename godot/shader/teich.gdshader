shader_type spatial;
render_mode unshaded, shadows_disabled;
// Wasser auf der Minigolf-Bahn. UV.x = Abstand zum Ufer
uniform vec3 tropfen = vec3(0.0, 0.0, -1.0);
varying vec3 w;
void vertex() {
	w = VERTEX;
	VERTEX.y += (sin(VERTEX.x * 4.0 + TIME * 1.6) + sin(VERTEX.z * 5.0 - TIME * 1.3)) * 0.008;
}
void fragment() {
	vec2 p = w.xz;
	float d = UV.x;
	float t = TIME;
	// Zwei ineinander verschobene Wellenzüge
	float a = sin(p.x * 4.5 + t * 1.2 + sin(p.y * 4.0 - t * 0.9) * 1.3);
	float b = sin(p.y * 6.0 - t * 1.0 + sin(p.x * 3.5 + t * 0.7) * 1.5);
	float v = a + b;
	vec3 c = mix(vec3(0.20, 0.68, 0.84), vec3(0.06, 0.36, 0.70), smoothstep(0.0, 0.5, d));
	c += v * 0.035;
	c = mix(c, vec3(0.72, 0.93, 1.0), smoothstep(0.16, 0.02, abs(v - 0.55)) * 0.6);
	// Ringe, wo ein Ball hineingefallen ist
	float r = distance(p, tropfen.xy);
	float ring = smoothstep(0.07, 0.0, abs(r - tropfen.z * 0.9)) + smoothstep(0.05, 0.0, abs(r - tropfen.z * 0.9 + 0.22));
	c = mix(c, vec3(1.0), clamp(ring, 0.0, 1.0) * clamp(1.0 - tropfen.z / 1.6, 0.0, 1.0) * step(0.0, tropfen.z));
	// Schaum am Ufer
	float foam = 0.05 + 0.025 * sin(t * 1.8 + (p.x + p.y) * 7.0);
	c = mix(c, vec3(0.94, 0.99, 1.0), smoothstep(foam + 0.02, foam - 0.02, d) * 0.9);
	ALBEDO = pow(c, vec3(1.7));
}

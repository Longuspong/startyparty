shader_type spatial;
render_mode diffuse_burley;
#include "ecke.gdshaderinc"
#include "noise.gdshaderinc"
// Alles auf dem Brett: eine Farbe je Ecke, dazu wie stark sie von selbst leuchtet (alpha).
// Was zwischen Kamera und Figur steht, wird gerastert durchsichtig. Grünes bewegt sich leicht im Wind
global uniform vec3 blick_von;
global uniform vec3 blick_auf;
global uniform float blick_weite;
global uniform float glut;
uniform float wind = 0.0;
uniform float weg = 0.0;
uniform vec3 faerben = vec3(1.0);
varying vec3 w;
void vertex() {
	w = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	if (wind > 0.0) {
		float leaf = clamp((COLOR.g - max(COLOR.r, COLOR.b)) * 4.0, 0.0, 1.0) * smoothstep(0.7, 2.6, w.y);
		float t = TIME * 1.4 + w.x * 0.45 + w.z * 0.35;
		VERTEX += vec3(sin(t), 0.0, cos(t * 0.8 + 1.0)) * wind * leaf * (0.7 + 0.3 * sin(TIME * 3.1 + w.x * 1.7));
	}
}
void fragment() {
	if (weg > 0.0) {
		// Abstand zum Sehstrahl von der Kamera zur Figur, nur davor
		vec3 ray = blick_auf - blick_von;
		float far = length(ray);
		ray /= far;
		vec3 rel = w - blick_von;
		float along = dot(rel, ray);
		float off = length(rel - ray * along);
		float hide = (1.0 - smoothstep(blick_weite * 0.6, blick_weite, off)) * smoothstep(0.5, 1.3, far - along) * weg;
		float grid = fract(52.9829189 * fract(dot(floor(FRAGCOORD.xy), vec2(0.06711056, 0.00583715))));
		if (hide * 0.82 > grid) {
			discard;
		}
	}
	vec3 c = ecke(COLOR.rgb) * faerben;
	ALBEDO = c * cloud(w.xz);
	ROUGHNESS = 0.82;
	SPECULAR = 0.35;
	RIM = 0.15;
	RIM_TINT = 0.6;
	EMISSION = c * COLOR.a * (0.3 + glut);
}

// Farbe einer Ecke oder eines Schnipsels, umgerechnet auf lineares Licht. Im Browser macht Godot das schon selbst
#if CURRENT_RENDERER == RENDERER_COMPATIBILITY
vec3 ecke(vec3 c) { return c; }
#else
vec3 ecke(vec3 c) { return pow(clamp(c, 0.0, 1.0), vec3(2.2)); }
#endif

import { jsx as _jsx, Fragment as _Fragment, jsxs as _jsxs } from "react/jsx-runtime";
import * as React from 'react';
import CrazyGLWrapper, { useContent, useHeroAnimationFrame, useScrollProgress, useHeroReady, } from '@crazygl/core';
import metadata from './metadata.json';
import './style.css';
/* ─────────────────────────────────────────────────────────────────────────
   Prism Cloud — Volumetric Plasma

   Multi-octave FBM cloud sampled with three color "wells" producing soft
   chromatic depth. A directional sun follows the pointer and brightens the
   field along its direction, with a tight bright core for emphasis. Caustic
   highlights from `pow(noise, 2.5)` etch streaks into the cloud. Vignette
   and grain finish the look.
   ───────────────────────────────────────────────────────────────────────── */
const VERT = `#version 300 es
in vec2 a_position;
void main() { gl_Position = vec4(a_position, 0.0, 1.0); }`;
const FRAG = `#version 300 es
precision highp float;
out vec4 outColor;

uniform vec2  u_resolution;
uniform float u_time;
uniform vec2  u_pointer;
uniform float u_scroll;
uniform vec3  u_a;
uniform vec3  u_b;
uniform vec3  u_c;
uniform vec3  u_bg;
uniform float u_intensity;
uniform float u_grain;
uniform float u_caustic;

vec3 hash33(vec3 p) {
	p = vec3(
		dot(p, vec3(127.1, 311.7, 74.7)),
		dot(p, vec3(269.5, 183.3, 246.1)),
		dot(p, vec3(113.5, 271.9, 124.6))
	);
	return -1.0 + 2.0 * fract(sin(p) * 43758.5453123);
}

float noise(vec3 p) {
	vec3 i = floor(p); vec3 f = fract(p);
	vec3 u = f * f * (3.0 - 2.0 * f);
	return mix(
		mix(
			mix(dot(hash33(i + vec3(0,0,0)), f - vec3(0,0,0)), dot(hash33(i + vec3(1,0,0)), f - vec3(1,0,0)), u.x),
			mix(dot(hash33(i + vec3(0,1,0)), f - vec3(0,1,0)), dot(hash33(i + vec3(1,1,0)), f - vec3(1,1,0)), u.x),
			u.y),
		mix(
			mix(dot(hash33(i + vec3(0,0,1)), f - vec3(0,0,1)), dot(hash33(i + vec3(1,0,1)), f - vec3(1,0,1)), u.x),
			mix(dot(hash33(i + vec3(0,1,1)), f - vec3(0,1,1)), dot(hash33(i + vec3(1,1,1)), f - vec3(1,1,1)), u.x),
			u.y),
		u.z);
}

float fbm(vec3 p) {
	float v = 0.0; float a = 0.5;
	for (int i = 0; i < 6; i++) { v += a * noise(p); p *= 2.05; a *= 0.5; }
	return v;
}

void main() {
	vec2 res = u_resolution;
	vec2 uv = gl_FragCoord.xy / res;
	vec2 centered = uv - 0.5;
	centered.x *= res.x / res.y;

	vec2 pointer = u_pointer - 0.5;
	pointer.x *= res.x / res.y;

	// Sun position drifts toward the pointer.
	vec2 sunPos = pointer * 0.85;
	float sunDist = length(centered - sunPos);

	// Three FBM samples, slightly offset, for color separation (chromatic).
	vec3 baseQ = vec3(centered * 1.6, u_time * 0.12 + u_scroll * 0.6);
	float n1 = fbm(baseQ + vec3(0.0, 0.0, 0.0));
	float n2 = fbm(baseQ + vec3(2.3, 1.7, 0.4) + n1 * 0.65);
	float n3 = fbm(baseQ + vec3(-1.8, 2.4, 0.9) + n2 * 0.55);

	vec3 col = u_bg;
	col += u_a * smoothstep(-0.05, 0.85, n1 + 0.18) * u_intensity;
	col += u_b * smoothstep(-0.05, 0.85, n2 + 0.18) * u_intensity * 0.9;
	col += u_c * smoothstep(-0.05, 0.85, n3 + 0.18) * u_intensity * 0.78;

	// Directional brightness from the sun.
	float lightFalloff = smoothstep(1.4, 0.0, sunDist);
	col += u_a * lightFalloff * 0.28;

	// Bright core where the sun sits.
	float core = pow(lightFalloff, 8.0);
	col += vec3(1.0, 0.95, 0.88) * core * 0.55;

	// Caustic streaks — sharp light filaments.
	float causticBase = pow(max(0.0, n2 * n3), 1.6);
	float causticStreak = pow(max(0.0, sin(n1 * 6.0 + u_time * 0.4)), 8.0);
	col += vec3(1.0) * causticBase * 0.18 * u_caustic;
	col += u_a * causticStreak * 0.18 * u_caustic;

	// Soft horizontal bar behind content for legibility.
	float contentBand = smoothstep(0.55, 0.0, abs(centered.y + 0.05)) *
	                    smoothstep(1.4, 0.4, abs(centered.x));
	col = mix(col, col * 0.74, contentBand * 0.45);

	// Vignette.
	float r = length(centered);
	col *= 1.0 - smoothstep(0.65, 1.45, r) * 0.6;

	// Grain — PCG2D integer hash. Both fract(sin(...)) and the float multi-
	// step variants leave visible structure when amplified, because any
	// floating-point hash is ultimately limited by the precision of the math
	// you do on the input coordinate. PCG operates on the integer bits of the
	// pixel and time and produces 32-bit-uniform output: even at full grain
	// amplitude there is no detectable spatial or temporal correlation. This
	// is the gold standard for per-pixel per-frame random.
	{
		uvec2 v = uvec2(gl_FragCoord.xy)
		        + uvec2(floatBitsToUint(u_time), floatBitsToUint(u_time * 1.6180339));
		v = v * 1664525u + 1013904223u;
		v.x += v.y * 1664525u;
		v.y += v.x * 1664525u;
		v ^= (v >> 16u);
		v.x += v.y * 1664525u;
		v.y += v.x * 1664525u;
		v ^= (v >> 16u);
		float g = float(v.x) * (1.0 / 4294967295.0);
		col += (g - 0.5) * u_grain;
	}

	outColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}`;
function parseHex(hex) {
    const h = hex.replace('#', '');
    const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
    const n = parseInt(full, 16);
    return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}
function compile(gl, type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
        const err = gl.getShaderInfoLog(s);
        gl.deleteShader(s);
        throw new Error(err || 'compile failed');
    }
    return s;
}
function PrismCloudHero(props) {
    const { size, input, reducedMotion, hueA = '#7b5cff', hueB = '#32d6ff', hueC = '#ff7ac6', backgroundColor = '#05050f', intensity = 1, speed = 0.5, grain = 0.03, caustic = 1, } = props;
    const content = useContent(props);
    useHeroReady(props);
    const canvasRef = React.useRef(null);
    const glRef = React.useRef(null);
    const programRef = React.useRef(null);
    const uRef = React.useRef({});
    const scroll = useScrollProgress(props.rootRef);
    React.useEffect(() => {
        const canvas = canvasRef.current;
        if (!canvas)
            return;
        const gl = canvas.getContext('webgl2', { antialias: false, alpha: false });
        if (!gl)
            return;
        glRef.current = gl;
        try {
            const program = gl.createProgram();
            gl.attachShader(program, compile(gl, gl.VERTEX_SHADER, VERT));
            gl.attachShader(program, compile(gl, gl.FRAGMENT_SHADER, FRAG));
            gl.linkProgram(program);
            if (!gl.getProgramParameter(program, gl.LINK_STATUS))
                throw new Error('link');
            programRef.current = program;
            const buf = gl.createBuffer();
            gl.bindBuffer(gl.ARRAY_BUFFER, buf);
            gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
            const loc = gl.getAttribLocation(program, 'a_position');
            gl.enableVertexAttribArray(loc);
            gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
            for (const name of [
                'u_resolution', 'u_time', 'u_pointer', 'u_scroll',
                'u_a', 'u_b', 'u_c', 'u_bg',
                'u_intensity', 'u_grain', 'u_caustic',
            ]) {
                uRef.current[name] = gl.getUniformLocation(program, name);
            }
            gl.useProgram(program);
        }
        catch {
            /* noop */
        }
    }, []);
    React.useEffect(() => {
        const canvas = canvasRef.current;
        const gl = glRef.current;
        if (!canvas || !gl)
            return;
        const dpr = Math.min(size.dpr, 2);
        const w = Math.max(1, Math.floor(size.width * dpr));
        const h = Math.max(1, Math.floor(size.height * dpr));
        if (canvas.width !== w)
            canvas.width = w;
        if (canvas.height !== h)
            canvas.height = h;
        gl.viewport(0, 0, w, h);
    }, [size.width, size.height, size.dpr]);
    useHeroAnimationFrame(props.rootRef, ({ elapsed }) => {
        const gl = glRef.current;
        const canvas = canvasRef.current;
        if (!gl || !canvas)
            return;
        const u = uRef.current;
        const [ar, ag, ab] = parseHex(hueA);
        const [br, bg, bb] = parseHex(hueB);
        const [cr, cg, cb] = parseHex(hueC);
        const [bgr, bgg, bgb] = parseHex(backgroundColor);
        const t = reducedMotion ? 0 : elapsed * speed;
        gl.uniform2f(u.u_resolution, canvas.width, canvas.height);
        gl.uniform1f(u.u_time, t);
        gl.uniform2f(u.u_pointer, input.x, 1 - input.y);
        gl.uniform1f(u.u_scroll, scroll);
        gl.uniform3f(u.u_a, ar, ag, ab);
        gl.uniform3f(u.u_b, br, bg, bb);
        gl.uniform3f(u.u_c, cr, cg, cb);
        gl.uniform3f(u.u_bg, bgr, bgg, bgb);
        gl.uniform1f(u.u_intensity, intensity);
        gl.uniform1f(u.u_grain, grain);
        gl.uniform1f(u.u_caustic, caustic);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
    });
    return (_jsxs(_Fragment, { children: [_jsx("crazygl-stage", { style: { background: backgroundColor }, children: _jsx("canvas", { ref: canvasRef, className: "crazygl-prism-cloud-canvas", "aria-hidden": "true" }) }), _jsx("crazygl-content", { children: content.node })] }));
}
export default function PrismCloud(props) {
    return _jsx(CrazyGLWrapper, { hero: PrismCloudHero, metadata: metadata, ...props });
}
export { metadata };

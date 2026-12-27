/*!
BSD 3-Clause License

Copyright (c) 2017 Google LLC. All rights reserved.

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are met:

1. Redistributions of source code must retain the above copyright notice, this
   list of conditions and the following disclaimer.

2. Redistributions in binary form must reproduce the above copyright notice,
   this list of conditions and the following disclaimer in the documentation
   and/or other materials provided with the distribution.

3. Neither the name of the copyright holder nor the names of its
   contributors may be used to endorse or promote products derived from
   this software without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS"
AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE
IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE
FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL
DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR
SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER
CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY,
OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
*/
// node_modules/@lit/reactive-element/css-tag.js
/**
* @license
* Copyright 2019 Google LLC
* SPDX-License-Identifier: BSD-3-Clause
*/
var o = globalThis, h = o.ShadowRoot && (o.ShadyCSS === void 0 || o.ShadyCSS.nativeShadow) && "adoptedStyleSheets" in Document.prototype && "replace" in CSSStyleSheet.prototype, g = Symbol(), ee = /* @__PURE__ */ new WeakMap(), i = class {
	constructor(e, t, n) {
		if (this._$cssResult$ = !0, n !== g) throw Error("CSSResult is not constructable. Use `unsafeCSS` or `css` instead.");
		this.cssText = e, this.t = t;
	}
	get styleSheet() {
		let e = this.o, t = this.t;
		if (h && e === void 0) {
			let n = t !== void 0 && t.length === 1;
			n && (e = ee.get(t)), e === void 0 && ((this.o = e = new CSSStyleSheet()).replaceSync(this.cssText), n && ee.set(t, e));
		}
		return e;
	}
	toString() {
		return this.cssText;
	}
}, a = (e) => new i(typeof e == "string" ? e : e + "", void 0, g), e = (e, ...t) => new i(e.length === 1 ? e[0] : t.reduce((t, n, r) => t + ((e) => {
	if (!0 === e._$cssResult$) return e.cssText;
	if (typeof e == "number") return e;
	throw Error("Value passed to 'css' function must be a 'css' function result: " + e + ". Use 'unsafeCSS' to pass non-literal values, but take care to ensure page security.");
})(n) + e[r + 1], e[0]), e, g), s = (e, t) => {
	if (h) e.adoptedStyleSheets = t.map((e) => e instanceof CSSStyleSheet ? e : e.styleSheet);
	else for (let n of t) {
		let t = document.createElement("style"), r = o.litNonce;
		r !== void 0 && t.setAttribute("nonce", r), t.textContent = n.cssText, e.appendChild(t);
	}
}, c = h ? (e) => e : (e) => e instanceof CSSStyleSheet ? ((e) => {
	let t = "";
	for (let n of e.cssRules) t += n.cssText;
	return a(t);
})(e) : e, 
// node_modules/@lit/reactive-element/reactive-element.js
/**
* @license
* Copyright 2017 Google LLC
* SPDX-License-Identifier: BSD-3-Clause
*/ { is: l, defineProperty: u, getOwnPropertyDescriptor: d, getOwnPropertyNames: f, getOwnPropertySymbols: p, getPrototypeOf: m } = Object, t = globalThis, n = t.trustedTypes, _ = n ? n.emptyScript : "", r = t.reactiveElementPolyfillSupport, v = (e, t) => e, te = {
	toAttribute(e, t) {
		switch (t) {
			case Boolean:
				e = e ? _ : null;
				break;
			case Object:
			case Array: e = e == null ? e : JSON.stringify(e);
		}
		return e;
	},
	fromAttribute(e, t) {
		let n = e;
		switch (t) {
			case Boolean:
				n = e !== null;
				break;
			case Number:
				n = e === null ? null : Number(e);
				break;
			case Object:
			case Array: try {
				n = JSON.parse(e);
			} catch {
				n = null;
			}
		}
		return n;
	}
}, ne = (e, t) => !l(e, t), re = {
	attribute: !0,
	type: String,
	converter: te,
	reflect: !1,
	useDefault: !1,
	hasChanged: ne
};
Symbol.metadata ??= Symbol("metadata"), t.litPropertyMetadata ??= /* @__PURE__ */ new WeakMap();
var y = class extends HTMLElement {
	static addInitializer(e) {
		this._$Ei(), (this.l ??= []).push(e);
	}
	static get observedAttributes() {
		return this.finalize(), this._$Eh && [...this._$Eh.keys()];
	}
	static createProperty(e, t = re) {
		if (t.state && (t.attribute = !1), this._$Ei(), this.prototype.hasOwnProperty(e) && ((t = Object.create(t)).wrapped = !0), this.elementProperties.set(e, t), !t.noAccessor) {
			let n = Symbol(), r = this.getPropertyDescriptor(e, n, t);
			r !== void 0 && u(this.prototype, e, r);
		}
	}
	static getPropertyDescriptor(e, t, n) {
		let { get: r, set: i } = d(this.prototype, e) ?? {
			get() {
				return this[t];
			},
			set(e) {
				this[t] = e;
			}
		};
		return {
			get: r,
			set(t) {
				let a = r?.call(this);
				i?.call(this, t), this.requestUpdate(e, a, n);
			},
			configurable: !0,
			enumerable: !0
		};
	}
	static getPropertyOptions(e) {
		return this.elementProperties.get(e) ?? re;
	}
	static _$Ei() {
		if (this.hasOwnProperty(v("elementProperties"))) return;
		let e = m(this);
		e.finalize(), e.l !== void 0 && (this.l = [...e.l]), this.elementProperties = new Map(e.elementProperties);
	}
	static finalize() {
		if (this.hasOwnProperty(v("finalized"))) return;
		if (this.finalized = !0, this._$Ei(), this.hasOwnProperty(v("properties"))) {
			let e = this.properties, t = [...f(e), ...p(e)];
			for (let n of t) this.createProperty(n, e[n]);
		}
		let e = this[Symbol.metadata];
		if (e !== null) {
			let t = litPropertyMetadata.get(e);
			if (t !== void 0) for (let [e, n] of t) this.elementProperties.set(e, n);
		}
		this._$Eh = /* @__PURE__ */ new Map();
		for (let [e, t] of this.elementProperties) {
			let n = this._$Eu(e, t);
			n !== void 0 && this._$Eh.set(n, e);
		}
		this.elementStyles = this.finalizeStyles(this.styles);
	}
	static finalizeStyles(e) {
		let t = [];
		if (Array.isArray(e)) {
			let n = new Set(e.flat(1 / 0).reverse());
			for (let e of n) t.unshift(c(e));
		} else e !== void 0 && t.push(c(e));
		return t;
	}
	static _$Eu(e, t) {
		let n = t.attribute;
		return !1 === n ? void 0 : typeof n == "string" ? n : typeof e == "string" ? e.toLowerCase() : void 0;
	}
	constructor() {
		super(), this._$Ep = void 0, this.isUpdatePending = !1, this.hasUpdated = !1, this._$Em = null, this._$Ev();
	}
	_$Ev() {
		this._$ES = new Promise((e) => this.enableUpdating = e), this._$AL = /* @__PURE__ */ new Map(), this._$E_(), this.requestUpdate(), this.constructor.l?.forEach((e) => e(this));
	}
	addController(e) {
		(this._$EO ??= /* @__PURE__ */ new Set()).add(e), this.renderRoot !== void 0 && this.isConnected && e.hostConnected?.();
	}
	removeController(e) {
		this._$EO?.delete(e);
	}
	_$E_() {
		let e = /* @__PURE__ */ new Map(), t = this.constructor.elementProperties;
		for (let n of t.keys()) this.hasOwnProperty(n) && (e.set(n, this[n]), delete this[n]);
		e.size > 0 && (this._$Ep = e);
	}
	createRenderRoot() {
		let e = this.shadowRoot ?? this.attachShadow(this.constructor.shadowRootOptions);
		return s(e, this.constructor.elementStyles), e;
	}
	connectedCallback() {
		this.renderRoot ??= this.createRenderRoot(), this.enableUpdating(!0), this._$EO?.forEach((e) => e.hostConnected?.());
	}
	enableUpdating(e) {}
	disconnectedCallback() {
		this._$EO?.forEach((e) => e.hostDisconnected?.());
	}
	attributeChangedCallback(e, t, n) {
		this._$AK(e, n);
	}
	_$ET(e, t) {
		let n = this.constructor.elementProperties.get(e), r = this.constructor._$Eu(e, n);
		if (r !== void 0 && !0 === n.reflect) {
			let i = (n.converter?.toAttribute === void 0 ? te : n.converter).toAttribute(t, n.type);
			this._$Em = e, i == null ? this.removeAttribute(r) : this.setAttribute(r, i), this._$Em = null;
		}
	}
	_$AK(e, t) {
		let n = this.constructor, r = n._$Eh.get(e);
		if (r !== void 0 && this._$Em !== r) {
			let e = n.getPropertyOptions(r), i = typeof e.converter == "function" ? { fromAttribute: e.converter } : e.converter?.fromAttribute === void 0 ? te : e.converter;
			this._$Em = r;
			let a = i.fromAttribute(t, e.type);
			this[r] = a ?? this._$Ej?.get(r) ?? a, this._$Em = null;
		}
	}
	requestUpdate(e, t, n, r = !1, i) {
		if (e !== void 0) {
			let a = this.constructor;
			if (!1 === r && (i = this[e]), n ??= a.getPropertyOptions(e), !((n.hasChanged ?? ne)(i, t) || n.useDefault && n.reflect && i === this._$Ej?.get(e) && !this.hasAttribute(a._$Eu(e, n)))) return;
			this.C(e, t, n);
		}
		!1 === this.isUpdatePending && (this._$ES = this._$EP());
	}
	C(e, t, { useDefault: n, reflect: r, wrapped: i }, a) {
		n && !(this._$Ej ??= /* @__PURE__ */ new Map()).has(e) && (this._$Ej.set(e, a ?? t ?? this[e]), !0 !== i || a !== void 0) || (this._$AL.has(e) || (this.hasUpdated || n || (t = void 0), this._$AL.set(e, t)), !0 === r && this._$Em !== e && (this._$Eq ??= /* @__PURE__ */ new Set()).add(e));
	}
	async _$EP() {
		this.isUpdatePending = !0;
		try {
			await this._$ES;
		} catch (e) {
			Promise.reject(e);
		}
		let e = this.scheduleUpdate();
		return e != null && await e, !this.isUpdatePending;
	}
	scheduleUpdate() {
		return this.performUpdate();
	}
	performUpdate() {
		if (!this.isUpdatePending) return;
		if (!this.hasUpdated) {
			if (this.renderRoot ??= this.createRenderRoot(), this._$Ep) {
				for (let [e, t] of this._$Ep) this[e] = t;
				this._$Ep = void 0;
			}
			let e = this.constructor.elementProperties;
			if (e.size > 0) for (let [t, n] of e) {
				let { wrapped: e } = n, r = this[t];
				!0 !== e || this._$AL.has(t) || r === void 0 || this.C(t, void 0, n, r);
			}
		}
		let e = !1, t = this._$AL;
		try {
			(e = this.shouldUpdate(t)) ? (this.willUpdate(t), this._$EO?.forEach((e) => e.hostUpdate?.()), this.update(t)) : this._$EM();
		} catch (t) {
			throw e = !1, this._$EM(), t;
		}
		e && this._$AE(t);
	}
	willUpdate(e) {}
	_$AE(e) {
		this._$EO?.forEach((e) => e.hostUpdated?.()), this.hasUpdated || (this.hasUpdated = !0, this.firstUpdated(e)), this.updated(e);
	}
	_$EM() {
		this._$AL = /* @__PURE__ */ new Map(), this.isUpdatePending = !1;
	}
	get updateComplete() {
		return this.getUpdateComplete();
	}
	getUpdateComplete() {
		return this._$ES;
	}
	shouldUpdate(e) {
		return !0;
	}
	update(e) {
		this._$Eq &&= this._$Eq.forEach((e) => this._$ET(e, this[e])), this._$EM();
	}
	updated(e) {}
	firstUpdated(e) {}
};
y.elementStyles = [], y.shadowRootOptions = { mode: "open" }, y[v("elementProperties")] = /* @__PURE__ */ new Map(), y[v("finalized")] = /* @__PURE__ */ new Map(), r?.({ ReactiveElement: y }), (t.reactiveElementVersions ??= []).push("2.1.2");
// node_modules/lit-html/lit-html.js
/**
* @license
* Copyright 2017 Google LLC
* SPDX-License-Identifier: BSD-3-Clause
*/
var ie = globalThis, ae = (e) => e, b = ie.trustedTypes, oe = b ? b.createPolicy("lit-html", { createHTML: (e) => e }) : void 0, se = "$lit$", x = `lit$${Math.random().toFixed(9).slice(2)}$`, ce = "?" + x, le = `<${ce}>`, S = document, C = () => S.createComment(""), w = (e) => e === null || typeof e != "object" && typeof e != "function", ue = Array.isArray, de = "[ 	\n\f\r]", T = /<(?:(!--|\/[^a-zA-Z])|(\/?[a-zA-Z][^>\s]*)|(\/?$))/g, et = /-->/g, tt = />/g, E = RegExp(`>|${de}(?:([^\\s"'>=/]+)(${de}*=${de}*(?:[^ 	
\f\r"'\`<>=]|("|')|))|$)`, "g"), nt = /'/g, rt = /"/g, it = /^(?:script|style|textarea|title)$/i, at = (e) => (t, ...n) => ({
	_$litType$: e,
	strings: t,
	values: n
}), D = at(1), O = at(2), k = Symbol.for("lit-noChange"), A = Symbol.for("lit-nothing"), ot = /* @__PURE__ */ new WeakMap(), j = S.createTreeWalker(S, 129);
function st(e, t) {
	if (!ue(e) || !e.hasOwnProperty("raw")) throw Error("invalid template strings array");
	return oe === void 0 ? t : oe.createHTML(t);
}
var ct = (e, t) => {
	let n = e.length - 1, r = [], i, a = t === 2 ? "<svg>" : t === 3 ? "<math>" : "", o = T;
	for (let t = 0; t < n; t++) {
		let n = e[t], s, c, l = -1, u = 0;
		for (; u < n.length && (o.lastIndex = u, (c = o.exec(n)) !== null);) u = o.lastIndex, o === T ? c[1] === "!--" ? o = et : c[1] === void 0 ? c[2] === void 0 ? c[3] !== void 0 && (o = E) : (it.test(c[2]) && (i = RegExp("</" + c[2], "g")), o = E) : o = tt : o === E ? c[0] === ">" ? (o = i ?? T, l = -1) : c[1] === void 0 ? l = -2 : (l = o.lastIndex - c[2].length, s = c[1], o = c[3] === void 0 ? E : c[3] === "\"" ? rt : nt) : o === rt || o === nt ? o = E : o === et || o === tt ? o = T : (o = E, i = void 0);
		let d = o === E && e[t + 1].startsWith("/>") ? " " : "";
		a += o === T ? n + le : l >= 0 ? (r.push(s), n.slice(0, l) + se + n.slice(l) + x + d) : n + x + (l === -2 ? t : d);
	}
	return [st(e, a + (e[n] || "<?>") + (t === 2 ? "</svg>" : t === 3 ? "</math>" : "")), r];
}, lt = class e {
	constructor({ strings: t, _$litType$: n }, r) {
		let i;
		this.parts = [];
		let a = 0, o = 0, s = t.length - 1, c = this.parts, [l, u] = ct(t, n);
		if (this.el = e.createElement(l, r), j.currentNode = this.el.content, n === 2 || n === 3) {
			let e = this.el.content.firstChild;
			e.replaceWith(...e.childNodes);
		}
		for (; (i = j.nextNode()) !== null && c.length < s;) {
			if (i.nodeType === 1) {
				if (i.hasAttributes()) for (let e of i.getAttributeNames()) if (e.endsWith(se)) {
					let t = u[o++], n = i.getAttribute(e).split(x), r = /([.?@])?(.*)/.exec(t);
					c.push({
						type: 1,
						index: a,
						name: r[2],
						strings: n,
						ctor: r[1] === "." ? en : r[1] === "?" ? tn : r[1] === "@" ? nn : N
					}), i.removeAttribute(e);
				} else e.startsWith(x) && (c.push({
					type: 6,
					index: a
				}), i.removeAttribute(e));
				if (it.test(i.tagName)) {
					let e = i.textContent.split(x), t = e.length - 1;
					if (t > 0) {
						i.textContent = b ? b.emptyScript : "";
						for (let n = 0; n < t; n++) i.append(e[n], C()), j.nextNode(), c.push({
							type: 2,
							index: ++a
						});
						i.append(e[t], C());
					}
				}
			} else if (i.nodeType === 8) {
				if (i.data === ce) c.push({
					type: 2,
					index: a
				});
				else {
					let e = -1;
					for (; (e = i.data.indexOf(x, e + 1)) !== -1;) c.push({
						type: 7,
						index: a
					}), e += x.length - 1;
				}
			}
			a++;
		}
	}
	static createElement(e, t) {
		let n = S.createElement("template");
		return n.innerHTML = e, n;
	}
};
function M(e, t, n = e, r) {
	if (t === k) return t;
	let i = r === void 0 ? n._$Cl : n._$Co?.[r], a = w(t) ? void 0 : t._$litDirective$;
	return i?.constructor !== a && (i?._$AO?.(!1), a === void 0 ? i = void 0 : (i = new a(e))._$AT(e, n, r), r === void 0 ? n._$Cl = i : (n._$Co ??= [])[r] = i), i !== void 0 && (t = M(e, i._$AS(e, t.values), i, r)), t;
}
var ut = class {
	constructor(e, t) {
		this._$AV = [], this._$AN = void 0, this._$AD = e, this._$AM = t;
	}
	get parentNode() {
		return this._$AM.parentNode;
	}
	get _$AU() {
		return this._$AM._$AU;
	}
	u(e) {
		let { el: { content: t }, parts: n } = this._$AD, r = (e?.creationScope ?? S).importNode(t, !0);
		j.currentNode = r;
		let i = j.nextNode(), a = 0, o = 0, s = n[0];
		for (; s !== void 0;) {
			if (a === s.index) {
				let t;
				s.type === 2 ? t = new dt(i, i.nextSibling, this, e) : s.type === 1 ? t = new s.ctor(i, s.name, s.strings, this, e) : s.type === 6 && (t = new rn(i, this, e)), this._$AV.push(t), s = n[++o];
			}
			a !== s?.index && (i = j.nextNode(), a++);
		}
		return j.currentNode = S, r;
	}
	p(e) {
		let t = 0;
		for (let n of this._$AV) n !== void 0 && (n.strings === void 0 ? n._$AI(e[t]) : (n._$AI(e, n, t), t += n.strings.length - 2)), t++;
	}
}, dt = class e {
	get _$AU() {
		return this._$AM?._$AU ?? this._$Cv;
	}
	constructor(e, t, n, r) {
		this.type = 2, this._$AH = A, this._$AN = void 0, this._$AA = e, this._$AB = t, this._$AM = n, this.options = r, this._$Cv = r?.isConnected ?? !0;
	}
	get parentNode() {
		let e = this._$AA.parentNode, t = this._$AM;
		return t !== void 0 && e?.nodeType === 11 && (e = t.parentNode), e;
	}
	get startNode() {
		return this._$AA;
	}
	get endNode() {
		return this._$AB;
	}
	_$AI(e, t = this) {
		e = M(this, e, t), w(e) ? e === A || e == null || e === "" ? (this._$AH !== A && this._$AR(), this._$AH = A) : e !== this._$AH && e !== k && this._(e) : e._$litType$ === void 0 ? e.nodeType === void 0 ? ((e) => ue(e) || typeof e?.[Symbol.iterator] == "function")(e) ? this.k(e) : this._(e) : this.T(e) : this.$(e);
	}
	O(e) {
		return this._$AA.parentNode.insertBefore(e, this._$AB);
	}
	T(e) {
		this._$AH !== e && (this._$AR(), this._$AH = this.O(e));
	}
	_(e) {
		this._$AH !== A && w(this._$AH) ? this._$AA.nextSibling.data = e : this.T(S.createTextNode(e)), this._$AH = e;
	}
	$(e) {
		let { values: t, _$litType$: n } = e, r = typeof n == "number" ? this._$AC(e) : (n.el === void 0 && (n.el = lt.createElement(st(n.h, n.h[0]), this.options)), n);
		if (this._$AH?._$AD === r) this._$AH.p(t);
		else {
			let e = new ut(r, this), n = e.u(this.options);
			e.p(t), this.T(n), this._$AH = e;
		}
	}
	_$AC(e) {
		let t = ot.get(e.strings);
		return t === void 0 && ot.set(e.strings, t = new lt(e)), t;
	}
	k(t) {
		ue(this._$AH) || (this._$AH = [], this._$AR());
		let n = this._$AH, r, i = 0;
		for (let a of t) i === n.length ? n.push(r = new e(this.O(C()), this.O(C()), this, this.options)) : r = n[i], r._$AI(a), i++;
		i < n.length && (this._$AR(r && r._$AB.nextSibling, i), n.length = i);
	}
	_$AR(e = this._$AA.nextSibling, t) {
		for (this._$AP?.(!1, !0, t); e !== this._$AB;) {
			let t = ae(e).nextSibling;
			ae(e).remove(), e = t;
		}
	}
	setConnected(e) {
		this._$AM === void 0 && (this._$Cv = e, this._$AP?.(e));
	}
}, N = class {
	get tagName() {
		return this.element.tagName;
	}
	get _$AU() {
		return this._$AM._$AU;
	}
	constructor(e, t, n, r, i) {
		this.type = 1, this._$AH = A, this._$AN = void 0, this.element = e, this.name = t, this._$AM = r, this.options = i, n.length > 2 || n[0] !== "" || n[1] !== "" ? (this._$AH = Array(n.length - 1).fill(/* @__PURE__ */ new String()), this.strings = n) : this._$AH = A;
	}
	_$AI(e, t = this, n, r) {
		let i = this.strings, a = !1;
		if (i === void 0) e = M(this, e, t, 0), (a = !w(e) || e !== this._$AH && e !== k) && (this._$AH = e);
		else {
			let r = e, o, s;
			for (e = i[0], o = 0; o < i.length - 1; o++) (s = M(this, r[n + o], t, o)) === k && (s = this._$AH[o]), a ||= !w(s) || s !== this._$AH[o], s === A ? e = A : e !== A && (e += (s ?? "") + i[o + 1]), this._$AH[o] = s;
		}
		a && !r && this.j(e);
	}
	j(e) {
		e === A ? this.element.removeAttribute(this.name) : this.element.setAttribute(this.name, e ?? "");
	}
}, en = class extends N {
	constructor() {
		super(...arguments), this.type = 3;
	}
	j(e) {
		this.element[this.name] = e === A ? void 0 : e;
	}
}, tn = class extends N {
	constructor() {
		super(...arguments), this.type = 4;
	}
	j(e) {
		this.element.toggleAttribute(this.name, !!e && e !== A);
	}
}, nn = class extends N {
	constructor(e, t, n, r, i) {
		super(e, t, n, r, i), this.type = 5;
	}
	_$AI(e, t = this) {
		if ((e = M(this, e, t, 0) ?? A) === k) return;
		let n = this._$AH, r = e === A && n !== A || e.capture !== n.capture || e.once !== n.once || e.passive !== n.passive, i = e !== A && (n === A || r);
		r && this.element.removeEventListener(this.name, this, n), i && this.element.addEventListener(this.name, this, e), this._$AH = e;
	}
	handleEvent(e) {
		typeof this._$AH == "function" ? this._$AH.call(this.options?.host ?? this.element, e) : this._$AH.handleEvent(e);
	}
}, rn = class {
	constructor(e, t, n) {
		this.element = e, this.type = 6, this._$AN = void 0, this._$AM = t, this.options = n;
	}
	get _$AU() {
		return this._$AM._$AU;
	}
	_$AI(e) {
		M(this, e);
	}
};
(0, ie.litHtmlPolyfillSupport)?.(lt, dt), (ie.litHtmlVersions ??= []).push("3.3.3");
var an = (e, t, n) => {
	let r = n?.renderBefore ?? t, i = r._$litPart$;
	if (i === void 0) {
		let e = n?.renderBefore ?? null;
		r._$litPart$ = i = new dt(t.insertBefore(C(), e), e, void 0, n ?? {});
	}
	return i._$AI(e), i;
}, 
// node_modules/lit-element/lit-element.js
/**
* @license
* Copyright 2017 Google LLC
* SPDX-License-Identifier: BSD-3-Clause
*/ on = globalThis, P = class extends y {
	constructor() {
		super(...arguments), this.renderOptions = { host: this }, this._$Do = void 0;
	}
	createRenderRoot() {
		let e = super.createRenderRoot();
		return this.renderOptions.renderBefore ??= e.firstChild, e;
	}
	update(e) {
		let t = this.render();
		this.hasUpdated || (this.renderOptions.isConnected = this.isConnected), super.update(e), this._$Do = an(t, this.renderRoot, this.renderOptions);
	}
	connectedCallback() {
		super.connectedCallback(), this._$Do?.setConnected(!0);
	}
	disconnectedCallback() {
		super.disconnectedCallback(), this._$Do?.setConnected(!1);
	}
	render() {
		return k;
	}
};
P._$litElement$ = !0, P.finalized = !0, on.litElementHydrateSupport?.({ LitElement: P }), (0, on.litElementPolyfillSupport)?.({ LitElement: P }), (on.litElementVersions ??= []).push("4.2.2");
var F = {
	celsius: "°C",
	fahrenheit: "°F",
	degree: "°",
	litres: "L",
	gallons: "gal",
	energy: "kWh"
}, I = {
	top: "Top",
	bottom: "Bottom",
	sensor: "Sensor",
	noValue: "N/A",
	minutes: "min",
	showerLeft: "Shower Left",
	range: (e, t) => `${String(e)}–${String(t)}\xA0min`,
	flow: "flow",
	return: "return",
	showerWater: "Shower Water",
	hotWater: "Hot Water",
	heating: "Heating",
	recovery: "Heat Recovery",
	shower: "Shower Running",
	heatBelow: (e) => `+${e} Not Hot Yet`,
	barTitle: "Estimated Heat Distribution",
	since: (e) => `Since\xA0${e}`,
	left: "Left",
	showers: "Showers",
	other: "Other Draws",
	loss: "Standing Loss",
	tank: (e) => `Hot water tank with ${e} of hot water`,
	noTank: "Hot water tank without values",
	waiting: "Waiting for the first readings of the tank",
	not_loaded: "The tank is not loaded"
}, 
// src/lib/format.ts
sn = 3.785411784;
function L(e, t, n, r) {
	return new Intl.NumberFormat(function(e) {
		switch (e?.locale?.number_format) {
			case "comma_decimal":
			case "none": return ["en-US"];
			case "decimal_comma": return ["de"];
			case "quote_decimal": return ["de-CH"];
			case "space_comma": return ["fr"];
			case "system": return;
			default: return e?.locale?.language === void 0 ? ["en"] : [e.locale.language];
		}
	}(e), {
		minimumFractionDigits: n,
		maximumFractionDigits: r,
		useGrouping: e?.locale?.number_format !== "none"
	}).format(t);
}
var cn = (e) => e?.config?.unit_system?.temperature === F.fahrenheit, ln = (e, t) => cn(e) ? t * 9 / 5 + 32 : t;
function un(e, t, n = !1) {
	return `${L(e, ln(e, t), +!!n, 1)}\xA0${cn(e) ? F.fahrenheit : F.celsius}`;
}
function R(e, t) {
	let n = e?.config?.unit_system?.volume === "gal";
	return `${L(e, n ? t / sn : t, 0, 0)}\xA0${n ? F.gallons : F.litres}`;
}
function dn(e, t) {
	return `${L(e, t, 1, 1)}\xA0${F.energy}`;
}
var er = (e) => e?.locale?.time_zone === "server" ? e.config?.time_zone : void 0;
function z(e, t) {
	let n = new Intl.DateTimeFormat("en-US", {
		year: "numeric",
		month: "numeric",
		day: "numeric",
		timeZone: er(e)
	}).formatToParts(t), r = (e) => Number(n.find((t) => t.type === e)?.value);
	return Date.UTC(r("year"), r("month") - 1, r("day")) / 864e5;
}
var tr = (e, t) => e !== null && Date.parse(e) > t;
function nr(e, t) {
	return e.heating ? "heating" : tr(e.recovery_until, t) ? "recovery" : "idle";
}
var rr = (e, t) => tr(e.shower_until, t), 
// src/types.ts
ir = {
	heater: "coil",
	pipes: "straight",
	heating_effect: "waves",
	low_minutes: 10,
	colors: {
		cold: "#039be5",
		medium: "#ffa726",
		hot: "#db4437"
	}
}, 
// node_modules/lit-html/directive.js
/**
* @license
* Copyright 2017 Google LLC
* SPDX-License-Identifier: BSD-3-Clause
*/
ar = {
	ATTRIBUTE: 1,
	CHILD: 2,
	PROPERTY: 3,
	BOOLEAN_ATTRIBUTE: 4,
	EVENT: 5,
	ELEMENT: 6
}, or = class {
	constructor(e) {}
	get _$AU() {
		return this._$AM._$AU;
	}
	_$AT(e, t, n) {
		this._$Ct = e, this._$AM = t, this._$Ci = n;
	}
	_$AS(e, t) {
		return this.update(e, t);
	}
	update(e, t) {
		return this.render(...t);
	}
}, 
// node_modules/lit-html/directives/style-map.js
/**
* @license
* Copyright 2018 Google LLC
* SPDX-License-Identifier: BSD-3-Clause
*/ sr = "important", cr = " !" + sr, B = ((e) => (...t) => ({
	_$litDirective$: e,
	values: t
}))(class extends or {
	constructor(e) {
		if (super(e), e.type !== ar.ATTRIBUTE || e.name !== "style" || e.strings?.length > 2) throw Error("The `styleMap` directive must be used in the `style` attribute and must be the only part in the attribute.");
	}
	render(e) {
		return Object.keys(e).reduce((t, n) => {
			let r = e[n];
			return r == null ? t : t + `${n = n.includes("-") ? n : n.replace(/(?:^(webkit|moz|ms|o)|)(?=[A-Z])/g, "-$&").toLowerCase()}:${r};`;
		}, "");
	}
	update(e, [t]) {
		let { style: n } = e.element;
		if (this.ft === void 0) return this.ft = new Set(Object.keys(t)), this.render(t);
		for (let e of this.ft) t[e] ?? (this.ft.delete(e), e.includes("-") ? n.removeProperty(e) : n[e] = null);
		for (let e in t) {
			let r = t[e];
			if (r != null) {
				this.ft.add(e);
				let t = typeof r == "string" && r.endsWith(cr);
				e.includes("-") || t ? n.setProperty(e, t ? r.slice(0, -11) : r, t ? sr : "") : n[e] = r;
			}
		}
		return k;
	}
}), 
// src/lib/colors.ts
V = {
	cold: 15,
	lukewarm: 25,
	medium: 38,
	hot: 60
}, lr = {
	lightness: .089,
	chroma: .94,
	hue: 21.6
}, H = (e, t, n, r) => `color-mix(in ${e}, ${t} ${String(Math.round(n * 10) / 10)}%, ${r})`, ur = (e) => e <= .04045 ? e / 12.92 : ((e + .055) / 1.055) ** 2.4, dr = (e) => Math.round(255 * Math.min(1, Math.max(0, ((e) => e <= .0031308 ? 12.92 * e : 1.055 * e ** (1 / 2.4) - .055)(Math.max(0, e))))).toString(16).padStart(2, "0");
function U(e, t) {
	let n = [
		[V.cold, t.cold],
		[V.lukewarm, function(e) {
			let [t = 0, n = 0, r = 0] = [
				1,
				3,
				5
			].map((t) => ur(parseInt(e.slice(t, t + 2), 16) / 255)), i = Math.cbrt(.4122214708 * t + .5363325363 * n + .0514459929 * r), a = Math.cbrt(.2119034982 * t + .6806995451 * n + .1073969566 * r), o = Math.cbrt(.0883024619 * t + .2817188376 * n + .6299787005 * r), s = .2104542553 * i + .793617785 * a - .0040720468 * o, c = 1.9779984951 * i - 2.428592205 * a + .4505937099 * o, l = .0259040371 * i + .7827717662 * a - .808675766 * o, u = Math.min(1, s + lr.lightness), d = Math.hypot(c, l) * lr.chroma, f = Math.atan2(l, c) + lr.hue * Math.PI / 180, p = d * Math.cos(f), m = d * Math.sin(f), h = (u + .3963377774 * p + .2158037573 * m) ** 3, g = (u - .1055613458 * p - .0638541728 * m) ** 3, _ = (u - .0894841775 * p - 1.291485548 * m) ** 3;
			return "#" + dr(4.0767416621 * h - 3.3077115913 * g + .2309699292 * _) + dr(-1.2684380046 * h + 2.6097574011 * g - .3413193965 * _) + dr(-.0041960863 * h - .7034186147 * g + 1.707614701 * _);
		}(t.medium)],
		[V.medium, t.medium],
		[V.hot, t.hot]
	], [r, i] = n[0];
	for (let [t, a] of n) {
		if (e === t) return a;
		if (e < t) return e < r ? i : H("oklab", a, (e - r) / (t - r) * 100, i);
		[r, i] = [t, a];
	}
	return i;
}
var ei = H("srgb", "var(--warning-color, #ffa600)", 56, "var(--primary-text-color)"), ti = H("srgb", "var(--error-color, #db4437)", 80, "var(--primary-text-color)"), ni = H("srgb", "var(--secondary-text-color)", 45, "var(--secondary-background-color)"), ri = H("srgb", "var(--secondary-text-color)", 65, "var(--secondary-background-color)"), ii = (e) => H("oklab", e.medium, 60, "var(--secondary-text-color)"), ai = (e) => H("oklab", e, 55, "#fff"), 
// src/lib/geometry.ts
W = {
	centre: 150,
	width: 126,
	top: 46,
	bottom: 314,
	dome: 24,
	wall: 9
}, G = W.centre - W.width / 2, K = W.centre + W.width / 2, oi = W.top + W.wall, q = W.bottom - W.wall, si = q - oi, ci = 8.5, li = 27, J = {
	line: G - 10,
	dot: G + W.wall + 9,
	radius: 5
};
function ui(e) {
	return {
		x: G - 11,
		y: -6,
		width: e === "bent" ? 198 : 174,
		height: 362
	};
}
var Y = (e) => q - e * si, di = (e, t, n) => Math.min(n, Math.max(t, e));
function ea(e, t, n, r, i) {
	let a = String((t - e) / 2);
	return `M${String(e)} ${String(n + i)}A${a} ${String(i)} 0 0 1 ${String(t)} ${String(n + i)}V${String(r - i)}A${a} ${String(i)} 0 0 1 ${String(e)} ${String(r - i)}Z`;
}
var ta = ea(G, K, W.top, W.bottom, W.dome), na = ea(G + W.wall, K - W.wall, oi, q, W.dome - W.wall * .6);
function ra(e, t) {
	let n = Y(di(t, .1, .35)), r = G + W.wall + li, i = K - W.wall - 14;
	if (e === "element") {
		let e = n - ci / 2;
		return {
			path: `M${String(K + 4)} ${String(e)}H${String(r)}`,
			width: ci,
			top: e,
			bottom: e,
			left: r,
			right: i
		};
	}
	let a = n - 2.5, o = 61 / 3, s = o / 2, c = a - o * 3, l = String(K + 14), u = `M${l} ${String(c)}`;
	for (let e = 0; e < 3; e++) {
		let t = e % 2 == 0, n = String(t ? r + s : i - s), a = String(c + o * (e + 1));
		u += `H${n}A10.166666666666666 10.166666666666666 0 0 ${t ? "0" : "1"} ${n} ${a}`;
	}
	return u += `H${l}`, {
		path: u,
		width: 5,
		top: c,
		bottom: a,
		left: r,
		right: i
	};
}
// src/view/tank.ts
var ia = [
	0,
	.25,
	.5,
	.75,
	1
], aa = (e, t) => e.heating && t.heater === "coil" && e.flow !== null && e.return !== null;
function oa(e, t, n, r) {
	let { outlet: i, inlet: a, arrow: o } = function(e) {
		let t = W.centre;
		return e === "bent" ? {
			outlet: `M${String(t)} ${String(W.top + 20)}V34Q${String(t)} 20 ${String(t + 14)} 20H${String(t + 102)}`,
			inlet: `M${String(t + 120)} 340H${String(t + 14)}Q${String(t)} 340 ${String(t)} 326V${String(W.bottom - 20)}`,
			arrow: `M${String(t + 101)} 8L${String(t + 121)} 20L${String(t + 101)} 32Z`
		} : {
			outlet: `M${String(t)} ${String(W.top + 20)}V12`,
			inlet: `M${String(t)} 348V${String(W.bottom - 20)}`,
			arrow: `M${String(t - 12)} 13L${String(t)} -3L${String(t + 12)} 13Z`
		};
	}(e);
	return O`<g class="pipes">
    <path class="pipe outlet" d=${i} stroke=${t} stroke-width=${12} />
    <path class="arrow" d=${o} fill=${t} />
    <path class="pipe inlet" d=${a} stroke=${n} stroke-width=${12} />
    ${r ? [i, a].map((e) => O`<path class="flow" d=${e} />`) : ""}
  </g>`;
}
var sa = () => O`<path class="outer" d=${ta} />`;
function X(e, t, n, r, i = 1) {
	return O`<path class=${t} d=${e.path} stroke=${n} stroke-width=${r} opacity=${i} />`;
}
// src/view/full.ts
var Z = {
	shower_minutes: "mdi:timer-outline",
	shower_litres: "mdi:shower-head",
	tank_litres: "mdi:water-boiler",
	heating: "mdi:heat-wave",
	recovery: "mdi:recycle",
	shower: "mdi:water",
	heatBelow: "mdi:thermometer-chevron-up"
}, ca = .93, la = .05, ua = 11, da = (e, t) => `${String((t - e.x) / e.width * 100)}%`, Q = (e, t) => `${String((t - e.y) / e.height * 100)}%`;
function eo(e, t, n) {
	return D`<div class="label ${e}" style=${B({ top: n })}><b>${t}</b><span>${I[e]}</span></div>`;
}
function $(e, t, n) {
	return D`<div class="row ${e}">
    <ha-icon .icon=${t} aria-hidden="true"></ha-icon>
    <div>${n}</div>
  </div>`;
}
function to({ id: e, message: t, options: n, hass: r, now: i }) {
	if (t.status !== "ok") return D`<div class="body without-data">
      <div class="tank ${n.pipes}">
        <div class="labels"></div>
        <div class="drawing">${function(e, t) {
		let n = ui(e.pipes), r = "var(--divider-color)";
		return O`<svg viewBox="${n.x} ${n.y} ${n.width} ${n.height}" role="img" aria-label=${t}>
    ${oa(e.pipes, r, r, !1)}
    ${sa()}
    <path class="hollow-inside" d=${na} />
  </svg>`;
	}(n, I.noTank)}</div>
      </div>
      <div class="info reason">${I[t.status]}</div>
    </div>`;
	let a = ui(n.pipes);
	return D`<div class="body">
      <div class="tank ${n.pipes}">
        ${function(e, t, n) {
		let { profile: r, sensor: i } = t.layers, a = Q(n, Y(i)), o = t.tank_sensor === null ? I.noValue : un(e, t.tank_sensor, !0);
		return D`<div class="labels">
    ${eo("top", un(e, r[r.length - 1] ?? t.t_cold), `min(${Q(n, Y(ca))}, calc(${a} - var(--label-height)))`)}
    ${eo("sensor", o, a)}
    ${eo("bottom", un(e, r[0] ?? t.t_cold), `max(${Q(n, Y(la))}, calc(${a} + var(--label-height)))`)}
  </div>`;
	}(r, t, a)}
        <div class="drawing">
          ${function(e, t, n, r, i) {
		let { colors: a } = n, { profile: o, unusable: s } = t.layers, c = ui(n.pipes), l = nr(t, r), u = ra(n.heater, s), d = aa(t, n), f = t.flow ?? 0, p = d ? `url(#${e}-coil)` : a.medium, m = d ? U(f, a) : a.medium;
		return O`<svg viewBox="${c.x} ${c.y} ${c.width} ${c.height}" role="img" aria-label=${i}>
    <defs>
      <linearGradient id="${e}-water" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1=${q} y2=${oi}>
        ${o.map((e, t) => O`<stop offset=${t / (o.length - 1)} stop-color=${U(e, a)} />`)}
      </linearGradient>
      <clipPath id="${e}-inside"><path d=${na} /></clipPath>
      ${d ? O`<linearGradient id="${e}-coil" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1=${u.top}
              y2=${u.bottom}>
              ${ia.map((e) => O`<stop offset=${e} stop-color=${U(f + ((t.return ?? 0) - f) * e, a)} />`)}
            </linearGradient>` : ""}
    </defs>
    ${oa(n.pipes, U(o[o.length - 1] ?? t.t_cold, a), U(t.t_cold, a), rr(t, r))}
    ${sa()}
    <path class="water" d=${na} fill="url(#${e}-water)" />
    ${l === "heating" ? function(e, t, n, r, i) {
			let a = n.heating_effect;
			if (a === "none") return "";
			let o = r.right - r.left, s = function(e, t, n) {
				let r = t + .05, i = function(e, t) {
					let n = di(t, 0, 1) * (e.length - 1), r = Math.floor(n), i = e[r] ?? 0;
					return i + ((e[r + 1] ?? i) - i) * (n - r);
				}(e, r) + .5, a = e.length - 1, o = e.findIndex((e, t) => t / a > r && e > i), s = o < 0 ? 1 : o / a;
				return {
					end: s,
					travel: di(n - Y(s), 40, 150)
				};
			}(t.layers.profile, t.layers.unusable, r.top), c = (e) => r.left + o * e, l;
			if (a === "halo") l = O`<ellipse class="aura" cx=${c(.5)} cy=${(r.top + r.bottom) / 2} rx=${o * .95}
      ry=${(r.bottom - r.top) / 2 + 34} fill="url(#${e}-tint)" />`;
			else if (a === "waves") {
				let e = Math.max(10, s.travel - 31);
				l = [
					.12,
					.5,
					.88
				].map((t, n) => O`<path class="wave" style="--rise: ${-e}px; animation-delay: ${-n * 1.2}s"
        d="M${c(t)} ${r.top - 9}q5 -5.5 0 -11t0 -11" />`);
			} else l = [
				.1,
				.62,
				.34,
				.9,
				.2,
				.76
			].map((t, n) => O`<ellipse class="patch" style="--rise: ${-s.travel}px; animation-delay: ${-n * .83}s"
        cx=${c(t)} cy=${r.top + n % 2 * 6} rx="24" ry="17" fill="url(#${e}-tint)" />`);
			return O`<radialGradient id="${e}-tint">
      <stop offset="0" stop-color=${ai(i)} stop-opacity="0.9" />
      <stop offset="1" stop-color=${ai(i)} stop-opacity="0" />
    </radialGradient>
    <g class="effect ${a}" data-end=${s.end} data-travel=${s.travel} clip-path="url(#${e}-inside)">
      ${l}
    </g>`;
		}(e, t, n, u, m) : ""}
    ${function(e, t, n, r) {
			let { width: i } = t, a = r.heater === "coil", o;
			if (e === "heating") o = O`<g class="glow">
        ${X(t, "halo-outer", n, i + 13, .35)}${X(t, "halo-inner", "#fff", i + 7, .45)}
      </g>
      ${X(t, "edge", "#fff", i + 3)}${X(t, "wire", n, i)}
      ${a ? X(t, "run", "#fff", 2) : ""}`;
			else if (e === "recovery") {
				let e = ii(r.colors);
				o = O`${X(t, "halo-outer", e, i + 11, .22)}${X(t, "edge", "#fff", i + 4)}
      ${X(t, "wire", e, i)}${a ? X(t, "run slow", "#fff", 2) : ""}`;
			} else o = O`${X(t, "edge", "var(--card-background-color, #fff)", i + 2.5, .55)}
      ${X(t, "wire", ri, i)}`;
			return O`<g class="heater ${r.heater}" data-state=${e}>${o}${a ? "" : O`<g class="box">
    <rect x=${K - 1} y=${t.bottom - 16} width="22" height="32" rx="4" />
    <path d="M${K + 21} ${t.bottom}h14" />
  </g>`}</g>`;
		}(l, u, p, n)}
    ${function(e) {
			let t = Y(e.layers.sensor);
			return O`<g class="marker">
    <path d="M${J.line} ${t}H${J.dot - J.radius}" />
    <circle class=${e.tank_sensor === null ? "hollow" : "measured"} cx=${J.dot} cy=${t} r=${J.radius} />
  </g>`;
		}(t)}
  </svg>`;
	}(e, t, n, i, I.tank(R(r, t.tank_litres)))}
          ${function(e, t, n, r) {
		if (!aa(t, n)) return A;
		let i = ra(n.heater, t.layers.unusable), a = da(r, K + 3), o = (t, n, i) => D`<span class="coil-temperature ${t}-temperature" style=${B({
			left: a,
			top: Q(r, i)
		})}
      ><span class="hidden">${I[t]} </span>${function(e, t) {
			return `${L(e, ln(e, t), 0, 0)}${F.degree}`;
		}(e, n)}</span
    >`;
		return [o("flow", t.flow ?? 0, i.top - ua), o("return", t.return ?? 0, i.bottom + ua)];
	}(r, t, n, a)}
        </div>
      </div>
      <div class="info">${function(e, t, n) {
		let r = t.minutes_low === t.minutes_high ? A : D`<span class="range">${I.range(t.minutes_low, t.minutes_high)}</span>`;
		return D`
    ${$("minutes", Z.shower_minutes, D`<div class="big ${(
		// src/lib/state.ts
		function(e, t) {
			return t <= 0 || e >= t ? "none" : e < t / 2 ? "alarm" : "warning";
		})(t.shower_minutes, n.low_minutes)}">
          ${t.shower_minutes}${"\xA0"}<small>${I.minutes}</small>
        </div>
        ${r}<span>${I.showerLeft}</span>`)}
    ${$("shower-water", Z.shower_litres, D`<b>${R(e, t.shower_litres)}</b><span>${I.showerWater}</span>`)}
    ${$("hot-water", Z.tank_litres, D`<b>${R(e, t.tank_litres)}</b><span>${I.hotWater}</span>`)}
  `;
	}(r, t, n)}${function(e, t, n) {
		let r = nr(t, n);
		return D`<div class="statuses">
    ${r === "heating" ? $("status heating", Z.heating, I.heating) : A}
    ${r === "recovery" ? $("status recovery", Z.recovery, I.recovery) : A}
    ${rr(t, n) ? $("status shower", Z.shower, I.shower) : A}
    ${t.heat_below >= .1 ? $("status heat-below", Z.heatBelow, I.heatBelow(dn(e, t.heat_below))) : A}
  </div>`;
	}(r, t, i)}</div>
    </div>
    ${function(e, t, n, r) {
		let i = {
			left: U(t.t_charged, n.colors),
			showers: n.colors.medium,
			other: U(t.t_cold, n.colors),
			loss: ni
		}, a = function(e) {
			let t = [
				"left",
				"showers",
				"other",
				"loss"
			], n = t.reduce((t, n) => t + Math.max(0, e[n]), 0);
			return t.map((t) => {
				let r = Math.max(0, e[t]);
				return {
					part: t,
					value: r,
					share: n > 0 ? r / n : 0
				};
			});
		}(t.heat);
		return D`<div class="use">
    <div class="title">
      <span>${I.barTitle}</span>
      <span class="since">${I.since(function(e, t, n) {
			let r = e?.locale, i = r?.language ?? "en-GB", a = er(e), o = Date.parse(t), s = (e) => e.replace(/\s/g, "\xA0"), c = s(new Intl.DateTimeFormat(i, {
				hour: "numeric",
				minute: "2-digit",
				timeZone: a,
				hourCycle: function(e) {
					let t = e?.time_format;
					if (t === "12" || t === "24") return t === "12";
					let n = t === "system" ? void 0 : e?.language;
					return new Intl.DateTimeFormat(n, { hour: "numeric" }).resolvedOptions().hour12 === !0;
				}(r) ? "h12" : "h23"
			}).format(o)), l = z(e, n) - z(e, o);
			return l <= 0 ? c : `${s(new Intl.DateTimeFormat(i, {
				...l < 7 ? { weekday: "short" } : {
					day: "numeric",
					month: "short"
				},
				timeZone: a
			}).format(o))}\xA0${c}`;
		}(e, t.heat.since, r))}</span>
    </div>
    <div class="bar">
      ${a.filter((e) => e.value > 0).map((e) => D`<div
              class="segment ${e.part}"
              style=${B({
			width: `${String(e.share * 100)}%`,
			background: i[e.part]
		})}
            ></div>`)}
    </div>
    <div class="legend">
      ${a.map((t) => D`<div class=${t.part}>
            <i style=${B({ background: i[t.part] })}></i>${I[t.part]}
            ${dn(e, t.value)}
          </div>`)}
    </div>
  </div>`;
	}(r, t, n, i)}`;
}
// src/view/styles.ts
var no = e`
  .name {
    padding: 16px;
  }
  .card {
    padding: 12px 16px;
    font-size: 14px;
    line-height: 1.35;
    color: var(--primary-text-color);
    container-type: inline-size;
  }
  .body {
    display: grid;
    grid-template-columns: minmax(0, 1.3fr) minmax(0, 1fr);
    gap: 8px;
    align-items: center;
  }

  /* The tank and the temperatures beside it. */
  .tank {
    display: grid;
    grid-template-columns: 4.6em minmax(0, 1fr);
    padding-bottom: 0.6em;
  }
  .tank.straight {
    padding-right: 0.8em;
  }
  .drawing,
  .labels {
    position: relative;
  }
  .labels {
    --label-height: 2.45em;
  }
  .label {
    position: absolute;
    /* The gap to the sensor marker's line. */
    right: 5px;
    margin-top: -0.6em;
    text-align: right;
    line-height: 1.15em;
    white-space: nowrap;
  }
  .label b {
    display: block;
    font-weight: 500;
  }
  .label span {
    display: block;
    font-size: 0.9em;
    color: var(--secondary-text-color);
  }
  .coil-temperature {
    position: absolute;
    font-size: 0.9em;
    line-height: 1;
    color: var(--secondary-text-color);
    white-space: nowrap;
  }
  .flow-temperature {
    transform: translateY(-100%);
  }
  /* Read by screen readers, not shown. */
  .hidden {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }

  /* The drawing. */
  svg {
    display: block;
    width: 100%;
    height: auto;
    overflow: visible;
  }
  .pipe,
  .flow,
  .heater path,
  .marker path,
  .wave {
    fill: none;
  }
  .outer {
    fill: var(--secondary-background-color);
    stroke: var(--divider-color);
    stroke-width: 2;
  }
  .hollow-inside {
    fill: var(--card-background-color, #fff);
    stroke: var(--divider-color);
    stroke-width: 2;
  }
  .heater path {
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  /* The outer ends of the coil's pipes are cut straight, and its glow and light edge end flush with them. */
  .heater.coil path {
    stroke-linecap: butt;
  }
  .box rect {
    fill: var(--secondary-background-color);
    stroke: var(--secondary-text-color);
    stroke-width: 2;
  }
  .heater .box path {
    stroke: var(--secondary-text-color);
    stroke-width: 3;
  }
  .marker path {
    stroke: var(--primary-text-color);
    stroke-width: 2.5;
    stroke-linecap: round;
  }
  .marker circle {
    stroke: var(--primary-text-color);
    stroke-width: 2.5;
  }
  .marker .measured {
    fill: var(--card-background-color, #fff);
  }
  .marker .hollow {
    fill: none;
  }

  /* Motion: dashes along the pipes and the coil, and the warmth in the water. */
  .flow {
    stroke: #fff;
    stroke-opacity: 0.65;
    stroke-width: 4;
    stroke-linecap: round;
    stroke-dasharray: 3 9;
    animation: dash 1.1s linear infinite;
  }
  .heater .run {
    stroke-opacity: 0.85;
    stroke-dasharray: 5 7;
    animation: dash 1.6s linear infinite;
  }
  .heater .run.slow {
    stroke-opacity: 0.6;
    animation-duration: 3.2s;
  }
  @keyframes dash {
    to {
      stroke-dashoffset: -24;
    }
  }
  .glow {
    animation: glow 2.5s ease-in-out infinite;
  }
  @keyframes glow {
    50% {
      opacity: 0.55;
    }
  }
  .wave {
    stroke: #fff;
    stroke-width: 2.5;
    stroke-linecap: round;
    opacity: 0;
    animation: wave 3.6s linear infinite;
  }
  @keyframes wave {
    0% {
      opacity: 0;
      transform: translateY(0);
    }
    30% {
      opacity: 0.85;
    }
    100% {
      opacity: 0;
      transform: translateY(var(--rise));
    }
  }
  .patch {
    transform-box: fill-box;
    transform-origin: center;
    opacity: 0;
    animation: patch 5s ease-out infinite;
  }
  @keyframes patch {
    0% {
      opacity: 0;
      transform: translateY(0) scale(0.5);
    }
    25% {
      opacity: 0.62;
    }
    100% {
      opacity: 0;
      transform: translateY(var(--rise)) scale(1.5);
    }
  }
  .aura {
    opacity: 0.25;
    animation: aura 4s ease-in-out infinite;
  }
  @keyframes aura {
    50% {
      opacity: 0.7;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .flow,
    .heater .run,
    .glow,
    .aura {
      animation: none;
    }
    .aura {
      opacity: 0.4;
    }
    .wave,
    .patch {
      display: none;
    }
  }

  /* The figures and status texts. */
  .row {
    display: grid;
    grid-template-columns: 22px minmax(0, 1fr);
    column-gap: 8px;
    margin-bottom: 12px;
  }
  .row ha-icon {
    --mdc-icon-size: 22px;
    display: flex;
    height: 22px;
    color: var(--secondary-text-color);
  }
  .row b {
    display: block;
    font-weight: 500;
    font-size: 18px;
    line-height: 22px;
  }
  .row span {
    display: block;
    color: var(--secondary-text-color);
  }
  .row span.range {
    white-space: nowrap;
  }
  .row.minutes ha-icon {
    margin-top: 7px;
  }
  .big {
    font-size: 34px;
    line-height: 1.05;
    font-weight: 500;
  }
  .big small {
    font-size: 16px;
    font-weight: 400;
  }
  .big.warning {
    color: ${a(ei)};
  }
  .big.alarm {
    color: ${a(ti)};
  }
  .statuses {
    min-height: 5.4em;
  }
  .row.status {
    align-items: center;
    margin-bottom: 4px;
    color: var(--secondary-text-color);
  }
  .row.status ha-icon {
    --mdc-icon-size: 18px;
    height: 18px;
    justify-content: center;
  }
  .reason {
    color: var(--secondary-text-color);
  }

  /* The bar. */
  .use {
    margin-top: 8px;
    padding-top: 8px;
    border-top: 1px solid var(--divider-color);
  }
  .title {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    column-gap: 8px;
  }
  .since {
    color: var(--secondary-text-color);
  }
  .bar {
    display: flex;
    height: 22px;
    margin: 6px 0;
    overflow: hidden;
    background: var(--secondary-background-color);
    border: 1px solid color-mix(in srgb, var(--secondary-text-color) 50%, transparent);
    border-radius: 6px;
  }
  /* Sets neighbouring parts of the bar apart, also in nearly the same colour, without changing their widths. */
  .segment + .segment {
    box-shadow: inset 2px 0 0 var(--card-background-color, #fff);
  }
  .legend {
    display: flex;
    flex-wrap: wrap;
    gap: 2px 14px;
    font-size: 13px;
    color: var(--secondary-text-color);
  }
  .legend > div {
    white-space: nowrap;
  }
  .legend i {
    display: inline-block;
    width: 10px;
    height: 10px;
    margin-right: 6px;
    border-radius: 2px;
  }

  @container (max-width: 340px) {
    .body {
      font-size: 13px;
      gap: 4px;
    }
    .big {
      font-size: 28px;
    }
    .row {
      grid-template-columns: 18px minmax(0, 1fr);
      column-gap: 5px;
    }
    .row ha-icon {
      --mdc-icon-size: 18px;
    }
    .row b {
      font-size: 16px;
    }
  }
`, ro = "Hot water tank", io = ["config", "locale"], ao = 6e4, oo = 0;
(
// src/lib/define.ts
function(e, t) {
	let n = customElements.get(e);
	n === void 0 ? customElements.define(e, t) : n !== t && console.warn(`${e} is already defined by another copy of the module; that copy stays in use.`);
})("hot-water-tank-card", class extends P {
	static {
		this.properties = {
			hass: { attribute: !1 },
			options: { attribute: !1 },
			message: { attribute: !1 }
		};
	}
	static {
		this.styles = no;
	}
	constructor() {
		super(), this.drawingId = `tank-${String(++oo)}`, this.stale = !1, this.drawnAt = 0, this.day = 0, this.options = ir;
	}
	connectedCallback() {
		super.connectedCallback(), this.redraw();
	}
	disconnectedCallback() {
		super.disconnectedCallback(), clearTimeout(this.timer);
	}
	shouldUpdate(e) {
		let t = this.stale;
		if (this.stale = !1, t || !this.hasUpdated || e.size !== 1 || !e.has("hass")) return !0;
		let n = e.get("hass");
		return io.some((e) => n?.[e] !== this.hass?.[e]);
	}
	redraw() {
		this.stale = !0, this.requestUpdate();
	}
	render() {
		let { message: e } = this;
		if (!e) return D`<ha-card><div class="name">${ro}</div></ha-card>`;
		let t = Date.now();
		return this.drawnAt = t, this.day = z(this.hass, t), D`<ha-card><div class="card">${to({
			id: this.drawingId,
			message: e,
			options: this.options,
			hass: this.hass,
			now: t
		})}</div></ha-card>`;
	}
	updated() {
		this.schedule(this.drawnAt);
	}
	schedule(e) {
		clearTimeout(this.timer);
		let { message: t } = this;
		if (t?.status !== "ok" || !this.isConnected) return;
		let n = function(e, t) {
			let n = [e.shower_until, e.recovery_until].filter((e) => e !== null).map((e) => Date.parse(e)).filter((e) => e > t);
			return n.length > 0 ? Math.min(...n) : void 0;
		}(t, e), r = Math.min(ao - e % ao, n === void 0 ? ao : n - e);
		this.timer = setTimeout(() => {
			let e = Date.now();
			n !== void 0 && e >= n || z(this.hass, e) !== this.day ? this.redraw() : this.schedule(e);
		}, r);
	}
});

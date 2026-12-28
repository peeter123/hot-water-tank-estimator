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
var o = globalThis, ne = o.ShadowRoot && (o.ShadyCSS === void 0 || o.ShadyCSS.nativeShadow) && "adoptedStyleSheets" in Document.prototype && "replace" in CSSStyleSheet.prototype, re = Symbol(), ae = /* @__PURE__ */ new WeakMap(), i = class {
	constructor(e, t, n) {
		if (this._$cssResult$ = !0, n !== re) throw Error("CSSResult is not constructable. Use `unsafeCSS` or `css` instead.");
		this.cssText = e, this.t = t;
	}
	get styleSheet() {
		let e = this.o, t = this.t;
		if (ne && e === void 0) {
			let n = t !== void 0 && t.length === 1;
			n && (e = ae.get(t)), e === void 0 && ((this.o = e = new CSSStyleSheet()).replaceSync(this.cssText), n && ae.set(t, e));
		}
		return e;
	}
	toString() {
		return this.cssText;
	}
}, a = (e) => new i(typeof e == "string" ? e : e + "", void 0, re), e = (e, ...t) => new i(e.length === 1 ? e[0] : t.reduce((t, n, r) => t + ((e) => {
	if (!0 === e._$cssResult$) return e.cssText;
	if (typeof e == "number") return e;
	throw Error("Value passed to 'css' function must be a 'css' function result: " + e + ". Use 'unsafeCSS' to pass non-literal values, but take care to ensure page security.");
})(n) + e[r + 1], e[0]), e, re), s = (e, t) => {
	if (ne) e.adoptedStyleSheets = t.map((e) => e instanceof CSSStyleSheet ? e : e.styleSheet);
	else for (let n of t) {
		let t = document.createElement("style"), r = o.litNonce;
		r !== void 0 && t.setAttribute("nonce", r), t.textContent = n.cssText, e.appendChild(t);
	}
}, c = ne ? (e) => e : (e) => e instanceof CSSStyleSheet ? ((e) => {
	let t = "";
	for (let n of e.cssRules) t += n.cssText;
	return a(t);
})(e) : e, 
// node_modules/@lit/reactive-element/reactive-element.js
/**
* @license
* Copyright 2017 Google LLC
* SPDX-License-Identifier: BSD-3-Clause
*/ { is: l, defineProperty: u, getOwnPropertyDescriptor: d, getOwnPropertyNames: f, getOwnPropertySymbols: ee, getPrototypeOf: te } = Object, t = globalThis, n = t.trustedTypes, ie = n ? n.emptyScript : "", r = t.reactiveElementPolyfillSupport, p = (e, t) => e, oe = {
	toAttribute(e, t) {
		switch (t) {
			case Boolean:
				e = e ? ie : null;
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
}, se = (e, t) => !l(e, t), ce = {
	attribute: !0,
	type: String,
	converter: oe,
	reflect: !1,
	useDefault: !1,
	hasChanged: se
};
Symbol.metadata ??= Symbol("metadata"), t.litPropertyMetadata ??= /* @__PURE__ */ new WeakMap();
var m = class extends HTMLElement {
	static addInitializer(e) {
		this._$Ei(), (this.l ??= []).push(e);
	}
	static get observedAttributes() {
		return this.finalize(), this._$Eh && [...this._$Eh.keys()];
	}
	static createProperty(e, t = ce) {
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
		return this.elementProperties.get(e) ?? ce;
	}
	static _$Ei() {
		if (this.hasOwnProperty(p("elementProperties"))) return;
		let e = te(this);
		e.finalize(), e.l !== void 0 && (this.l = [...e.l]), this.elementProperties = new Map(e.elementProperties);
	}
	static finalize() {
		if (this.hasOwnProperty(p("finalized"))) return;
		if (this.finalized = !0, this._$Ei(), this.hasOwnProperty(p("properties"))) {
			let e = this.properties, t = [...f(e), ...ee(e)];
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
			let i = (n.converter?.toAttribute === void 0 ? oe : n.converter).toAttribute(t, n.type);
			this._$Em = e, i == null ? this.removeAttribute(r) : this.setAttribute(r, i), this._$Em = null;
		}
	}
	_$AK(e, t) {
		let n = this.constructor, r = n._$Eh.get(e);
		if (r !== void 0 && this._$Em !== r) {
			let e = n.getPropertyOptions(r), i = typeof e.converter == "function" ? { fromAttribute: e.converter } : e.converter?.fromAttribute === void 0 ? oe : e.converter;
			this._$Em = r;
			let a = i.fromAttribute(t, e.type);
			this[r] = a ?? this._$Ej?.get(r) ?? a, this._$Em = null;
		}
	}
	requestUpdate(e, t, n, r = !1, i) {
		if (e !== void 0) {
			let a = this.constructor;
			if (!1 === r && (i = this[e]), n ??= a.getPropertyOptions(e), !((n.hasChanged ?? se)(i, t) || n.useDefault && n.reflect && i === this._$Ej?.get(e) && !this.hasAttribute(a._$Eu(e, n)))) return;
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
m.elementStyles = [], m.shadowRootOptions = { mode: "open" }, m[p("elementProperties")] = /* @__PURE__ */ new Map(), m[p("finalized")] = /* @__PURE__ */ new Map(), r?.({ ReactiveElement: m }), (t.reactiveElementVersions ??= []).push("2.1.2");
// node_modules/lit-html/lit-html.js
/**
* @license
* Copyright 2017 Google LLC
* SPDX-License-Identifier: BSD-3-Clause
*/
var le = globalThis, ue = (e) => e, de = le.trustedTypes, et = de ? de.createPolicy("lit-html", { createHTML: (e) => e }) : void 0, tt = "$lit$", h = `lit$${Math.random().toFixed(9).slice(2)}$`, nt = "?" + h, rt = `<${nt}>`, g = document, _ = () => g.createComment(""), v = (e) => e === null || typeof e != "object" && typeof e != "function", it = Array.isArray, at = "[ 	\n\f\r]", y = /<(?:(!--|\/[^a-zA-Z])|(\/?[a-zA-Z][^>\s]*)|(\/?$))/g, ot = /-->/g, st = />/g, b = RegExp(`>|${at}(?:([^\\s"'>=/]+)(${at}*=${at}*(?:[^ 	
\f\r"'\`<>=]|("|')|))|$)`, "g"), ct = /'/g, lt = /"/g, ut = /^(?:script|style|textarea|title)$/i, dt = (e) => (t, ...n) => ({
	_$litType$: e,
	strings: t,
	values: n
}), x = dt(1), S = dt(2), C = Symbol.for("lit-noChange"), w = Symbol.for("lit-nothing"), en = /* @__PURE__ */ new WeakMap(), T = g.createTreeWalker(g, 129);
function tn(e, t) {
	if (!it(e) || !e.hasOwnProperty("raw")) throw Error("invalid template strings array");
	return et === void 0 ? t : et.createHTML(t);
}
var nn = (e, t) => {
	let n = e.length - 1, r = [], i, a = t === 2 ? "<svg>" : t === 3 ? "<math>" : "", o = y;
	for (let t = 0; t < n; t++) {
		let n = e[t], s, c, l = -1, u = 0;
		for (; u < n.length && (o.lastIndex = u, (c = o.exec(n)) !== null);) u = o.lastIndex, o === y ? c[1] === "!--" ? o = ot : c[1] === void 0 ? c[2] === void 0 ? c[3] !== void 0 && (o = b) : (ut.test(c[2]) && (i = RegExp("</" + c[2], "g")), o = b) : o = st : o === b ? c[0] === ">" ? (o = i ?? y, l = -1) : c[1] === void 0 ? l = -2 : (l = o.lastIndex - c[2].length, s = c[1], o = c[3] === void 0 ? b : c[3] === "\"" ? lt : ct) : o === lt || o === ct ? o = b : o === ot || o === st ? o = y : (o = b, i = void 0);
		let d = o === b && e[t + 1].startsWith("/>") ? " " : "";
		a += o === y ? n + rt : l >= 0 ? (r.push(s), n.slice(0, l) + tt + n.slice(l) + h + d) : n + h + (l === -2 ? t : d);
	}
	return [tn(e, a + (e[n] || "<?>") + (t === 2 ? "</svg>" : t === 3 ? "</math>" : "")), r];
}, rn = class e {
	constructor({ strings: t, _$litType$: n }, r) {
		let i;
		this.parts = [];
		let a = 0, o = 0, s = t.length - 1, c = this.parts, [l, u] = nn(t, n);
		if (this.el = e.createElement(l, r), T.currentNode = this.el.content, n === 2 || n === 3) {
			let e = this.el.content.firstChild;
			e.replaceWith(...e.childNodes);
		}
		for (; (i = T.nextNode()) !== null && c.length < s;) {
			if (i.nodeType === 1) {
				if (i.hasAttributes()) for (let e of i.getAttributeNames()) if (e.endsWith(tt)) {
					let t = u[o++], n = i.getAttribute(e).split(h), r = /([.?@])?(.*)/.exec(t);
					c.push({
						type: 1,
						index: a,
						name: r[2],
						strings: n,
						ctor: r[1] === "." ? cn : r[1] === "?" ? ln : r[1] === "@" ? un : sn
					}), i.removeAttribute(e);
				} else e.startsWith(h) && (c.push({
					type: 6,
					index: a
				}), i.removeAttribute(e));
				if (ut.test(i.tagName)) {
					let e = i.textContent.split(h), t = e.length - 1;
					if (t > 0) {
						i.textContent = de ? de.emptyScript : "";
						for (let n = 0; n < t; n++) i.append(e[n], _()), T.nextNode(), c.push({
							type: 2,
							index: ++a
						});
						i.append(e[t], _());
					}
				}
			} else if (i.nodeType === 8) {
				if (i.data === nt) c.push({
					type: 2,
					index: a
				});
				else {
					let e = -1;
					for (; (e = i.data.indexOf(h, e + 1)) !== -1;) c.push({
						type: 7,
						index: a
					}), e += h.length - 1;
				}
			}
			a++;
		}
	}
	static createElement(e, t) {
		let n = g.createElement("template");
		return n.innerHTML = e, n;
	}
};
function E(e, t, n = e, r) {
	if (t === C) return t;
	let i = r === void 0 ? n._$Cl : n._$Co?.[r], a = v(t) ? void 0 : t._$litDirective$;
	return i?.constructor !== a && (i?._$AO?.(!1), a === void 0 ? i = void 0 : (i = new a(e))._$AT(e, n, r), r === void 0 ? n._$Cl = i : (n._$Co ??= [])[r] = i), i !== void 0 && (t = E(e, i._$AS(e, t.values), i, r)), t;
}
var an = class {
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
		let { el: { content: t }, parts: n } = this._$AD, r = (e?.creationScope ?? g).importNode(t, !0);
		T.currentNode = r;
		let i = T.nextNode(), a = 0, o = 0, s = n[0];
		for (; s !== void 0;) {
			if (a === s.index) {
				let t;
				s.type === 2 ? t = new on(i, i.nextSibling, this, e) : s.type === 1 ? t = new s.ctor(i, s.name, s.strings, this, e) : s.type === 6 && (t = new dn(i, this, e)), this._$AV.push(t), s = n[++o];
			}
			a !== s?.index && (i = T.nextNode(), a++);
		}
		return T.currentNode = g, r;
	}
	p(e) {
		let t = 0;
		for (let n of this._$AV) n !== void 0 && (n.strings === void 0 ? n._$AI(e[t]) : (n._$AI(e, n, t), t += n.strings.length - 2)), t++;
	}
}, on = class e {
	get _$AU() {
		return this._$AM?._$AU ?? this._$Cv;
	}
	constructor(e, t, n, r) {
		this.type = 2, this._$AH = w, this._$AN = void 0, this._$AA = e, this._$AB = t, this._$AM = n, this.options = r, this._$Cv = r?.isConnected ?? !0;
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
		e = E(this, e, t), v(e) ? e === w || e == null || e === "" ? (this._$AH !== w && this._$AR(), this._$AH = w) : e !== this._$AH && e !== C && this._(e) : e._$litType$ === void 0 ? e.nodeType === void 0 ? ((e) => it(e) || typeof e?.[Symbol.iterator] == "function")(e) ? this.k(e) : this._(e) : this.T(e) : this.$(e);
	}
	O(e) {
		return this._$AA.parentNode.insertBefore(e, this._$AB);
	}
	T(e) {
		this._$AH !== e && (this._$AR(), this._$AH = this.O(e));
	}
	_(e) {
		this._$AH !== w && v(this._$AH) ? this._$AA.nextSibling.data = e : this.T(g.createTextNode(e)), this._$AH = e;
	}
	$(e) {
		let { values: t, _$litType$: n } = e, r = typeof n == "number" ? this._$AC(e) : (n.el === void 0 && (n.el = rn.createElement(tn(n.h, n.h[0]), this.options)), n);
		if (this._$AH?._$AD === r) this._$AH.p(t);
		else {
			let e = new an(r, this), n = e.u(this.options);
			e.p(t), this.T(n), this._$AH = e;
		}
	}
	_$AC(e) {
		let t = en.get(e.strings);
		return t === void 0 && en.set(e.strings, t = new rn(e)), t;
	}
	k(t) {
		it(this._$AH) || (this._$AH = [], this._$AR());
		let n = this._$AH, r, i = 0;
		for (let a of t) i === n.length ? n.push(r = new e(this.O(_()), this.O(_()), this, this.options)) : r = n[i], r._$AI(a), i++;
		i < n.length && (this._$AR(r && r._$AB.nextSibling, i), n.length = i);
	}
	_$AR(e = this._$AA.nextSibling, t) {
		for (this._$AP?.(!1, !0, t); e !== this._$AB;) {
			let t = ue(e).nextSibling;
			ue(e).remove(), e = t;
		}
	}
	setConnected(e) {
		this._$AM === void 0 && (this._$Cv = e, this._$AP?.(e));
	}
}, sn = class {
	get tagName() {
		return this.element.tagName;
	}
	get _$AU() {
		return this._$AM._$AU;
	}
	constructor(e, t, n, r, i) {
		this.type = 1, this._$AH = w, this._$AN = void 0, this.element = e, this.name = t, this._$AM = r, this.options = i, n.length > 2 || n[0] !== "" || n[1] !== "" ? (this._$AH = Array(n.length - 1).fill(/* @__PURE__ */ new String()), this.strings = n) : this._$AH = w;
	}
	_$AI(e, t = this, n, r) {
		let i = this.strings, a = !1;
		if (i === void 0) e = E(this, e, t, 0), (a = !v(e) || e !== this._$AH && e !== C) && (this._$AH = e);
		else {
			let r = e, o, s;
			for (e = i[0], o = 0; o < i.length - 1; o++) (s = E(this, r[n + o], t, o)) === C && (s = this._$AH[o]), a ||= !v(s) || s !== this._$AH[o], s === w ? e = w : e !== w && (e += (s ?? "") + i[o + 1]), this._$AH[o] = s;
		}
		a && !r && this.j(e);
	}
	j(e) {
		e === w ? this.element.removeAttribute(this.name) : this.element.setAttribute(this.name, e ?? "");
	}
}, cn = class extends sn {
	constructor() {
		super(...arguments), this.type = 3;
	}
	j(e) {
		this.element[this.name] = e === w ? void 0 : e;
	}
}, ln = class extends sn {
	constructor() {
		super(...arguments), this.type = 4;
	}
	j(e) {
		this.element.toggleAttribute(this.name, !!e && e !== w);
	}
}, un = class extends sn {
	constructor(e, t, n, r, i) {
		super(e, t, n, r, i), this.type = 5;
	}
	_$AI(e, t = this) {
		if ((e = E(this, e, t, 0) ?? w) === C) return;
		let n = this._$AH, r = e === w && n !== w || e.capture !== n.capture || e.once !== n.once || e.passive !== n.passive, i = e !== w && (n === w || r);
		r && this.element.removeEventListener(this.name, this, n), i && this.element.addEventListener(this.name, this, e), this._$AH = e;
	}
	handleEvent(e) {
		typeof this._$AH == "function" ? this._$AH.call(this.options?.host ?? this.element, e) : this._$AH.handleEvent(e);
	}
}, dn = class {
	constructor(e, t, n) {
		this.element = e, this.type = 6, this._$AN = void 0, this._$AM = t, this.options = n;
	}
	get _$AU() {
		return this._$AM._$AU;
	}
	_$AI(e) {
		E(this, e);
	}
};
(0, le.litHtmlPolyfillSupport)?.(rn, on), (le.litHtmlVersions ??= []).push("3.3.3");
var er = (e, t, n) => {
	let r = n?.renderBefore ?? t, i = r._$litPart$;
	if (i === void 0) {
		let e = n?.renderBefore ?? null;
		r._$litPart$ = i = new on(t.insertBefore(_(), e), e, void 0, n ?? {});
	}
	return i._$AI(e), i;
}, 
// node_modules/lit-element/lit-element.js
/**
* @license
* Copyright 2017 Google LLC
* SPDX-License-Identifier: BSD-3-Clause
*/ tr = globalThis, D = class extends m {
	constructor() {
		super(...arguments), this.renderOptions = { host: this }, this._$Do = void 0;
	}
	createRenderRoot() {
		let e = super.createRenderRoot();
		return this.renderOptions.renderBefore ??= e.firstChild, e;
	}
	update(e) {
		let t = this.render();
		this.hasUpdated || (this.renderOptions.isConnected = this.isConnected), super.update(e), this._$Do = er(t, this.renderRoot, this.renderOptions);
	}
	connectedCallback() {
		super.connectedCallback(), this._$Do?.setConnected(!0);
	}
	disconnectedCallback() {
		super.disconnectedCallback(), this._$Do?.setConnected(!1);
	}
	render() {
		return C;
	}
};
D._$litElement$ = !0, D.finalized = !0, tr.litElementHydrateSupport?.({ LitElement: D }), (0, tr.litElementPolyfillSupport)?.({ LitElement: D }), (tr.litElementVersions ??= []).push("4.2.2");
// src/lib/define.ts
function nr(e, t) {
	let n = customElements.get(e);
	n === void 0 ? customElements.define(e, t) : n !== t && console.warn(`${e} is already defined by another copy of the module; that copy stays in use.`);
}
var O = {
	celsius: "°C",
	fahrenheit: "°F",
	degree: "°",
	litres: "L",
	gallons: "gal",
	energy: "kWh"
}, k = {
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
	not_loaded: "The tank is not loaded",
	not_found: "The tank was not found",
	unauthorized: "No access to this tank",
	sample: "Sample Values"
}, rr = {
	name: "Hot Water Tank",
	description: "The water in the tank, the shower minutes left and the heat used since the last charge."
}, ir = {
	labels: {
		device_id: "Tank",
		layout: "Layout",
		heater: "Heater",
		pipes: "Water Pipes",
		heating_effect: "Heating Effect",
		low_minutes: "Low Warning Below",
		colors: "Water Colours",
		cold: "Cold",
		medium: "Medium",
		hot: "Hot"
	},
	helpers: {
		device_id: "Without a tank the card shows sample values.",
		layout: "Compact shows only the tank and the shower minutes.",
		heater: "Changes only the drawing. A heat pump boiler uses Coil.",
		heating_effect: "How the warmth in the water is drawn during a heating run.",
		low_minutes: "The shower minutes turn amber below this and red below half of it. 0 turns the warning off.",
		colors: "The colours of water at 15\xA0°C, 38\xA0°C and 60\xA0°C. To remove an own colour, delete it in the YAML."
	},
	options: {
		layout: {
			full: "Full",
			compact: "Compact"
		},
		heater: {
			coil: "Coil",
			element: "Element"
		},
		pipes: {
			straight: "Straight",
			bent: "Bent"
		},
		heating_effect: {
			waves: "Waves",
			patches: "Patches",
			halo: "Halo",
			none: "None"
		}
	}
}, A = {
	choice: (e, t) => `${e} must be ${t.slice(0, -1).join(", ")} or ${t[t.length - 1] ?? ""}`,
	device: "device_id must be the ID of a tank device",
	lowMinutes: "low_minutes must be a number from 0 to 60",
	colors: "colors must hold the colours cold, medium and hot",
	color: (e) => `colors.${e} must be a colour as #rrggbb or as [red, green, blue] from 0 to 255`
}, 
// src/types.ts
j = {
	layout: "full",
	heater: "coil",
	pipes: "straight",
	heating_effect: "waves",
	low_minutes: 10,
	colors: {
		cold: "#039be5",
		medium: "#ffa726",
		hot: "#db4437"
	}
}, ar = "hot_water_tank_estimator", 
// src/lib/config.ts
or = {
	layout: ["full", "compact"],
	heater: ["coil", "element"],
	pipes: ["straight", "bent"],
	heating_effect: [
		"waves",
		"patches",
		"halo",
		"none"
	]
}, sr = [
	"cold",
	"medium",
	"hot"
], cr = {
	min: 0,
	max: 60
}, M = (e) => typeof e == "object" && !!e && !Array.isArray(e), N = (e) => e == null || e === "";
function P(e, t) {
	let n = e[t];
	if (N(n)) return j[t];
	let r = or[t];
	if (typeof n == "string" && r.includes(n)) return n;
	throw Error(A.choice(t, r));
}
var lr = (e) => typeof e == "number" && Number.isInteger(e) && e >= 0 && e <= 255;
function F(e) {
	if (typeof e == "string") return /^#[0-9a-f]{6}$/i.test(e) ? e.toLowerCase() : void 0;
	if (Array.isArray(e) && e.length === 3 && e.every(lr)) return `#${e.map((e) => e.toString(16).padStart(2, "0")).join("")}`;
}
// src/lib/editor.ts
var I = (e) => ({
	name: e,
	required: !0,
	selector: { select: {
		mode: "dropdown",
		options: or[e].map((t) => ({
			value: t,
			label: ir.options[e][t]
		}))
	} }
}), ur = [
	{
		name: "device_id",
		selector: { device: { filter: { integration: ar } } }
	},
	I("layout"),
	I("heater"),
	I("pipes"),
	I("heating_effect"),
	{
		name: "low_minutes",
		selector: { number: {
			...cr,
			step: 1,
			mode: "box",
			unit_of_measurement: "min"
		} }
	},
	{
		name: "colors",
		type: "expandable",
		schema: sr.map((e) => ({
			name: e,
			selector: { color_rgb: {} }
		}))
	}
], dr = ur.filter((e) => e.name !== "heater" && e.name !== "heating_effect"), ei = ({ name: e }) => ir.labels[e] ?? e, ti = ({ name: e }) => ir.helpers[e] ?? "", ni = {
	layout: j.layout,
	heater: j.heater,
	pipes: j.pipes,
	heating_effect: j.heating_effect,
	low_minutes: j.low_minutes
}, ri = (e) => [
	1,
	3,
	5
].map((t) => parseInt(e.slice(t, t + 2), 16));
function ii(e, t = /* @__PURE__ */ new Set()) {
	let n = { ...e };
	for (let [e, r] of Object.entries(ni)) N(n[e]) && !t.has(e) && (n[e] = r);
	let r = M(e.colors) ? e.colors : {};
	return n.colors = Object.fromEntries(sr.map((e) => [e, ri(F(r[e]) ?? j.colors[e])])), n;
}
// src/editor.ts
var ai, oi = "hot-water-tank-card-editor";
nr(oi, (class extends D {
	constructor() {
		super(), this.emptied = /* @__PURE__ */ new Set(), this.changed = (e) => {
			if (e.stopPropagation(), !this.config) return;
			let { value: t } = e.detail;
			for (let [e, n] of Object.entries(t)) n === void 0 || n === "" ? this.emptied.add(e) : this.emptied.delete(e);
			this.config = function(e, t) {
				let n = ni, r = Object.fromEntries(Object.entries(t).filter(([t, r]) => t === "colors" ? !1 : t === "device_id" ? !N(r) : t in n ? !N(r) && (!N(e[t]) || r !== n[t]) : !0)), i = M(e.colors) ? e.colors : {}, a = M(t.colors) ? t.colors : {}, o = {};
				for (let e of sr) {
					let t = F(a[e]);
					t !== void 0 && (t === F(i[e]) ? o[e] = i[e] : t !== j.colors[e] && (o[e] = a[e]));
				}
				return Object.keys(o).length > 0 && (r.colors = o), r;
			}(this.config, t), this.dispatchEvent(new CustomEvent("config-changed", {
				detail: { config: this.config },
				bubbles: !0,
				composed: !0
			})), this.requestUpdate();
		}, customElements.get("ha-form") || customElements.whenDefined("ha-form").then(() => {
			this.requestUpdate();
		});
	}
	setConfig(e) {
		JSON.stringify(e) !== JSON.stringify(this.config) && (this.emptied = /* @__PURE__ */ new Set()), this.config = e;
	}
	render() {
		let { config: e } = this;
		return !e || !customElements.get("ha-form") ? w : x`<ha-form
      .hass=${this.hass}
      .data=${ii(e, this.emptied)}
      .schema=${e.layout === "compact" ? dr : ur}
      .computeLabel=${ei}
      .computeHelper=${ti}
      @value-changed=${this.changed}
    ></ha-form>`;
	}
	static #e = ai = () => (this.properties = {
		hass: { attribute: !1 },
		config: { attribute: !1 }
	}, this);
}, ai()));
// src/lib/format.ts
var si = 3.785411784;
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
var ci = (e) => e?.config?.unit_system?.temperature === O.fahrenheit, li = (e, t) => ci(e) ? t * 9 / 5 + 32 : t;
function ui(e, t, n = !1) {
	return `${L(e, li(e, t), +!!n, 1)}\xA0${ci(e) ? O.fahrenheit : O.celsius}`;
}
function R(e, t) {
	let n = e?.config?.unit_system?.volume === "gal";
	return `${L(e, n ? t / si : t, 0, 0)}\xA0${n ? O.gallons : O.litres}`;
}
function di(e, t) {
	return `${L(e, t, 1, 1)}\xA0${O.energy}`;
}
var ea = (e) => e?.locale?.time_zone === "server" ? e.config?.time_zone : void 0;
function z(e, t) {
	let n = new Intl.DateTimeFormat("en-US", {
		year: "numeric",
		month: "numeric",
		day: "numeric",
		timeZone: ea(e)
	}).formatToParts(t), r = (e) => Number(n.find((t) => t.type === e)?.value);
	return Date.UTC(r("year"), r("month") - 1, r("day")) / 864e5;
}
// src/lib/sample.ts
var ta = Array.from({ length: 81 }, (e, t) => Math.round((14 + 43 * Math.min(1, Math.max(0, (t / 80 - .375) / .35))) * 10) / 10), na = (e, t) => e !== null && Date.parse(e) > t;
function ra(e, t) {
	return e.heating ? "heating" : na(e.recovery_until, t) ? "recovery" : "idle";
}
var ia = (e, t) => na(e.shower_until, t), 
// src/lib/subscription.ts
aa = 5e3, oa = 6e4, sa = class {
	constructor(e) {
		this.onMessage = e, this.attempt = 0, this.socket = 0, this.lost = () => {
			this.socket++, this.stop = void 0, this.end();
		}, this.open = () => {
			this.end();
			let { connection: e, deviceId: t, attempt: n, socket: r } = this;
			e && t !== void 0 && e.connected !== !1 && e.subscribeMessage((e) => {
				n === this.attempt && this.onMessage(e);
			}, {
				type: `${ar}/subscribe_tank`,
				device_id: t
			}, { resubscribe: !1 }).then((e) => {
				n === this.attempt ? this.stop = e : r === this.socket && ca(e);
			}, (e) => {
				n === this.attempt && this.refused(typeof e == "object" && e && "code" in e ? e.code : void 0);
			});
		};
	}
	follow(e, t) {
		(e !== this.connection || t !== this.deviceId) && (this.close(), e && t !== void 0 && (this.connection = e, this.deviceId = t, e.addEventListener("ready", this.open), e.addEventListener("disconnected", this.lost), this.open()));
	}
	close() {
		this.connection?.removeEventListener("ready", this.open), this.connection?.removeEventListener("disconnected", this.lost), this.end(), this.connection = void 0, this.deviceId = void 0;
	}
	end() {
		this.attempt++, clearTimeout(this.retry), this.stop && ca(this.stop), this.stop = void 0;
	}
	refused(e) {
		let t = e === "not_found" || e === "unauthorized";
		this.onMessage({ status: t ? e : "not_loaded" }), this.retry = setTimeout(this.open, t ? oa : aa);
	}
};
function ca(e) {
	new Promise((t) => {
		t(e());
	}).catch(() => void 0);
}
// node_modules/lit-html/directive.js
/**
* @license
* Copyright 2017 Google LLC
* SPDX-License-Identifier: BSD-3-Clause
*/
var la = {
	ATTRIBUTE: 1,
	CHILD: 2,
	PROPERTY: 3,
	BOOLEAN_ATTRIBUTE: 4,
	EVENT: 5,
	ELEMENT: 6
}, ua = class {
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
*/ da = "important", eo = " !" + da, B = ((e) => (...t) => ({
	_$litDirective$: e,
	values: t
}))(class extends ua {
	constructor(e) {
		if (super(e), e.type !== la.ATTRIBUTE || e.name !== "style" || e.strings?.length > 2) throw Error("The `styleMap` directive must be used in the `style` attribute and must be the only part in the attribute.");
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
				let t = typeof r == "string" && r.endsWith(eo);
				e.includes("-") || t ? n.setProperty(e, t ? r.slice(0, -11) : r, t ? da : "") : n[e] = r;
			}
		}
		return C;
	}
}), 
// src/lib/geometry.ts
V = {
	centre: 150,
	width: 126,
	top: 46,
	bottom: 314,
	dome: 24,
	wall: 9
}, H = V.centre - V.width / 2, U = V.centre + V.width / 2, to = V.top + V.wall, no = V.bottom - V.wall, ro = no - to, io = 8.5, ao = 27, W = {
	line: H - 10,
	dot: H + V.wall + 9,
	radius: 5
};
function oo(e, t = !1) {
	return t ? {
		x: H - 2,
		y: -6,
		width: e === "bent" ? 188 : V.width + 4,
		height: 362
	} : {
		x: H - 11,
		y: -6,
		width: e === "bent" ? 198 : 174,
		height: 362
	};
}
var G = (e) => no - e * ro, so = (e, t, n) => Math.min(n, Math.max(t, e));
function co(e, t, n, r, i) {
	let a = String((t - e) / 2);
	return `M${String(e)} ${String(n + i)}A${a} ${String(i)} 0 0 1 ${String(t)} ${String(n + i)}V${String(r - i)}A${a} ${String(i)} 0 0 1 ${String(e)} ${String(r - i)}Z`;
}
var lo = co(H, U, V.top, V.bottom, V.dome), uo = co(H + V.wall, U - V.wall, to, no, V.dome - V.wall * .6);
function es(e, t) {
	let n = G(so(t, .1, .35)), r = H + V.wall + ao, i = U - V.wall - 14;
	if (e === "element") {
		let e = n - io / 2;
		return {
			path: `M${String(U + 4)} ${String(e)}H${String(r)}`,
			width: io,
			top: e,
			bottom: e,
			left: r,
			right: i
		};
	}
	let a = n - 2.5, o = 61 / 3, s = o / 2, c = a - o * 3, l = String(U + 14), u = `M${l} ${String(c)}`;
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
// src/view/parts.ts
var K = {
	shower_minutes: "mdi:timer-outline",
	shower_litres: "mdi:shower-head",
	tank_litres: "mdi:water-boiler",
	heating: "mdi:heat-wave",
	recovery: "mdi:recycle",
	shower: "mdi:water",
	heatBelow: "mdi:thermometer-chevron-up"
};
function ts(e, t, n, r, i) {
	let a = x`${t === null ? w : x`<ha-icon .icon=${t} aria-hidden="true"></ha-icon>`}<span
      class="content"
      >${n}</span
    >`;
	return r === null ? x`<div class="row ${e}">${a}</div>` : x`<button
    type="button"
    class="row ${e}"
    @click=${() => {
		i(r);
	}}
  >
    ${a}
  </button>`;
}
function ns(e, t) {
	return x`<span class="big ${(
	// src/lib/state.ts
	function(e, t) {
		return t <= 0 || e >= t ? "none" : e < t / 2 ? "alarm" : "warning";
	})(e.shower_minutes, t.low_minutes)}"
    >${e.shower_minutes}${"\xA0"}<small>${k.minutes}</small></span
  >`;
}
// src/lib/colors.ts
var q = {
	cold: 15,
	lukewarm: 25,
	medium: 38,
	hot: 60
}, rs = {
	lightness: .089,
	chroma: .94,
	hue: 21.6
}, is = (e) => e <= .04045 ? e / 12.92 : ((e + .055) / 1.055) ** 2.4, as = (e) => Math.round(255 * Math.min(1, Math.max(0, ((e) => e <= .0031308 ? 12.92 * e : 1.055 * e ** (1 / 2.4) - .055)(Math.max(0, e))))).toString(16).padStart(2, "0");
function J(e) {
	let [t = 0, n = 0, r = 0] = [
		1,
		3,
		5
	].map((t) => is(parseInt(e.slice(t, t + 2), 16) / 255)), i = Math.cbrt(.4122214708 * t + .5363325363 * n + .0514459929 * r), a = Math.cbrt(.2119034982 * t + .6806995451 * n + .1073969566 * r), o = Math.cbrt(.0883024619 * t + .2817188376 * n + .6299787005 * r);
	return [
		.2104542553 * i + .793617785 * a - .0040720468 * o,
		1.9779984951 * i - 2.428592205 * a + .4505937099 * o,
		.0259040371 * i + .7827717662 * a - .808675766 * o
	];
}
function Y([e, t, n]) {
	let r = (e + .3963377774 * t + .2158037573 * n) ** 3, i = (e - .1055613458 * t - .0638541728 * n) ** 3, a = (e - .0894841775 * t - 1.291485548 * n) ** 3;
	return "#" + as(4.0767416621 * r - 3.3077115913 * i + .2309699292 * a) + as(-1.2684380046 * r + 2.6097574011 * i - .3413193965 * a) + as(-.0041960863 * r - .7034186147 * i + 1.707614701 * a);
}
function os([e, t, n], r, [i, a, o]) {
	let s = (e, t) => e + (t - e) * r;
	return [
		s(i, e),
		s(a, t),
		s(o, n)
	];
}
function ss(e, t) {
	let n = [
		[q.cold, t.cold],
		[q.lukewarm, function(e) {
			let [t, n, r] = J(e), i = Math.min(1, t + rs.lightness), a = Math.hypot(n, r) * rs.chroma, o = Math.atan2(r, n) + rs.hue * Math.PI / 180;
			return Y([
				i,
				a * Math.cos(o),
				a * Math.sin(o)
			]);
		}(t.medium)],
		[q.medium, t.medium],
		[q.hot, t.hot]
	], [r, i] = n[0];
	for (let [t, a] of n) {
		if (e === t) return a;
		if (e < t) return e < r ? i : os(J(a), (e - r) / (t - r), J(i));
		[r, i] = [t, a];
	}
	return i;
}
function X(e, t) {
	let n = ss(e, t);
	return typeof n == "string" ? n : Y(n);
}
var cs = (e) => [
	1,
	3,
	5
].map((t) => parseInt(e.slice(t, t + 2), 16));
function ls(e, t, n, r, i) {
	let a = os(t, .5, e), o = (n + r) / 2, s = Y(a), c = cs(Y(t)), l = cs(Y(e)).map((e, t) => (e + (c[t] ?? 0)) / 2), u = Math.max(...cs(s).map((e, t) => Math.abs(e - (l[t] ?? 0))));
	return i === 0 || u <= 1 ? [] : [
		...ls(e, a, n, o, i - 1),
		{
			offset: o,
			color: s
		},
		...ls(a, t, o, r, i - 1)
	];
}
var Z = (e, t, n, r) => `color-mix(in ${e}, ${t} ${String(n)}%, ${r})`, us = Z("srgb", "var(--warning-color, #ffa600)", 56, "var(--primary-text-color)"), ds = Z("srgb", "var(--error-color, #db4437)", 80, "var(--primary-text-color)"), ec = Z("srgb", "var(--secondary-text-color)", 45, "var(--secondary-background-color)"), tc = Z("srgb", "var(--secondary-text-color)", 65, "var(--secondary-background-color)"), nc = Z("oklab", "var(--hwt-medium)", 60, "var(--secondary-text-color)"), 
// src/view/tank.ts
rc = [
	0,
	.25,
	.5,
	.75,
	1
], ic = (e, t) => e.heating && t.heater === "coil" && e.flow !== null && e.return !== null;
function ac(e, t, n, r) {
	let { outlet: i, inlet: a, arrow: o } = function(e) {
		let t = V.centre;
		return e === "bent" ? {
			outlet: `M${String(t)} ${String(V.top + 20)}V34Q${String(t)} 20 ${String(t + 14)} 20H${String(t + 102)}`,
			inlet: `M${String(t + 120)} 340H${String(t + 14)}Q${String(t)} 340 ${String(t)} 326V${String(V.bottom - 20)}`,
			arrow: `M${String(t + 101)} 8L${String(t + 121)} 20L${String(t + 101)} 32Z`
		} : {
			outlet: `M${String(t)} ${String(V.top + 20)}V12`,
			inlet: `M${String(t)} 348V${String(V.bottom - 20)}`,
			arrow: `M${String(t - 12)} 13L${String(t)} -3L${String(t + 12)} 13Z`
		};
	}(e);
	return S`<g class="pipes">
    <path class="pipe outlet" d=${i} stroke=${t} stroke-width=${12} />
    <path class="arrow" d=${o} fill=${t} />
    <path class="pipe inlet" d=${a} stroke=${n} stroke-width=${12} />
    ${r ? [i, a].map((e) => S`<path class="flow" d=${e} />`) : ""}
  </g>`;
}
var oc = () => S`<path class="outer" d=${lo} />`;
function Q(e, t, n, r, i = 1) {
	return S`<path class=${t} d=${e.path} stroke=${n} stroke-width=${r} opacity=${i} />`;
}
function sc(e, t, n, r, i) {
	let { colors: a } = n, { profile: o, unusable: s } = t.layers, c = n.layout === "compact", l = oo(n.pipes, c), u = ra(t, r), d = es(n.heater, s), f = ic(t, n), ee = t.flow ?? 0, te = f ? `url(#${e}-coil)` : a.medium, ne = f ? ee : q.medium;
	return S`<svg viewBox="${l.x} ${l.y} ${l.width} ${l.height}" role="img" aria-label=${i}>
    <defs>
      <linearGradient id="${e}-water" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1=${no} y2=${to}>
        ${function(e, t) {
		let n = e.length - 1, r = e.map((e) => ss(e, t)), i = r.some((e) => typeof e != "string"), a = (e) => typeof e == "string" ? J(e) : e;
		return r.flatMap((e, t) => {
			let o = {
				offset: t / n,
				color: typeof e == "string" ? e : Y(e)
			}, s = r[t + 1];
			return !i || s === void 0 ? [o] : [o, ...ls(a(e), a(s), o.offset, (t + 1) / n, 6)];
		});
	}(o, a).map(({ offset: e, color: t }) => S`<stop offset=${e} stop-color=${t} />`)}
      </linearGradient>
      <clipPath id="${e}-inside"><path d=${uo} /></clipPath>
      ${f ? S`<linearGradient id="${e}-coil" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1=${d.top}
              y2=${d.bottom}>
              ${rc.map((e) => S`<stop offset=${e} stop-color=${X(ee + ((t.return ?? 0) - ee) * e, a)} />`)}
            </linearGradient>` : ""}
    </defs>
    ${ac(n.pipes, X(o[o.length - 1] ?? t.t_cold, a), X(t.t_cold, a), ia(t, r))}
    ${oc()}
    <path class="water" d=${uo} fill="url(#${e}-water)" />
    ${c ? "" : S`${u === "heating" ? function(e, t, n, r, i) {
		let a = n.heating_effect;
		if (a === "none") return "";
		let o = r.right - r.left, s = function(e, t, n) {
			let r = t + .05, i = function(e, t) {
				let n = so(t, 0, 1) * (e.length - 1), r = Math.floor(n), i = e[r] ?? 0;
				return i + ((e[r + 1] ?? i) - i) * (n - r);
			}(e, r) + .5, a = e.length - 1, o = e.findIndex((e, t) => t / a > r && e > i), s = o < 0 ? 1 : o / a;
			return {
				end: s,
				travel: so(n - G(s), 40, 150)
			};
		}(t.layers.profile, t.layers.unusable, r.top), c = (e) => r.left + o * e, l;
		if (a === "halo") l = S`<ellipse class="aura" cx=${c(.5)} cy=${(r.top + r.bottom) / 2} rx=${o * .95}
      ry=${(r.bottom - r.top) / 2 + 34} fill="url(#${e}-tint)" />`;
		else if (a === "waves") {
			let e = Math.max(10, s.travel - 31);
			l = [
				.12,
				.5,
				.88
			].map((t, n) => S`<path class="wave" style="--rise: ${-e}px; animation-delay: ${-n * 1.2}s"
        d="M${c(t)} ${r.top - 9}q5 -5.5 0 -11t0 -11" />`);
		} else l = [
			.1,
			.62,
			.34,
			.9,
			.2,
			.76
		].map((t, n) => S`<ellipse class="patch" style="--rise: ${-s.travel}px; animation-delay: ${-n * .83}s"
        cx=${c(t)} cy=${r.top + n % 2 * 6} rx="24" ry="17" fill="url(#${e}-tint)" />`);
		let u = function(e, t) {
			let n = ss(e, t);
			return Y(os(typeof n == "string" ? J(n) : n, .55, J("#ffffff")));
		}(i, n.colors);
		return S`<radialGradient id="${e}-tint">
      <stop offset="0" stop-color=${u} stop-opacity="0.9" />
      <stop offset="1" stop-color=${u} stop-opacity="0" />
    </radialGradient>
    <g class="effect ${a}" data-end=${s.end} data-travel=${s.travel} clip-path="url(#${e}-inside)">
      ${l}
    </g>`;
	}(e, t, n, d, ne) : ""}
          ${function(e, t, n, r) {
		let { width: i } = t, a = r.heater === "coil", o;
		if (e === "heating") o = S`<g class="glow">
        ${Q(t, "halo-outer", n, i + 13, .35)}${Q(t, "halo-inner", "#fff", i + 7, .45)}
      </g>
      ${Q(t, "edge", "#fff", i + 3)}${Q(t, "wire", n, i)}
      ${a ? Q(t, "run", "#fff", 2) : ""}`;
		else if (e === "recovery") {
			let e = "var(--hwt-recovery)";
			o = S`${Q(t, "halo-outer", e, i + 11, .22)}${Q(t, "edge", "#fff", i + 4)}
      ${Q(t, "wire", e, i)}${a ? Q(t, "run slow", "#fff", 2) : ""}`;
		} else o = S`${Q(t, "edge", "var(--card-background-color, #fff)", i + 2.5, .55)}
      ${Q(t, "wire", "var(--hwt-idle)", i)}`;
		return S`<g class="heater ${r.heater}" data-state=${e} style="--hwt-medium: ${r.colors.medium}">${o}${a ? "" : S`<g class="box">
    <rect x=${U - 1} y=${t.bottom - 16} width="22" height="32" rx="4" />
    <path d="M${U + 21} ${t.bottom}h14" />
  </g>`}</g>`;
	}(u, d, te, n)}${function(e) {
		let t = G(e.layers.sensor);
		return S`<g class="marker">
    <path d="M${W.line} ${t}H${W.dot - W.radius}" />
    <circle class=${e.tank_sensor === null ? "hollow" : "measured"} cx=${W.dot} cy=${t} r=${W.radius} />
  </g>`;
	}(t)}`}
  </svg>`;
}
function cc(e, t) {
	let n = oo(e.pipes, e.layout === "compact"), r = "var(--divider-color)";
	return S`<svg viewBox="${n.x} ${n.y} ${n.width} ${n.height}" role="img" aria-label=${t}>
    ${ac(e.pipes, r, r, !1)}
    ${oc()}
    <path class="hollow-inside" d=${uo} />
  </svg>`;
}
// src/view/compact.ts
function lc({ id: e, message: t, options: n, hass: r, now: i, open: a }) {
	if (t?.status !== "ok") return x`<div class="compact without-data">
      <div class="drawing">${cc(n, k.noTank)}</div>
      <div class="reason" role="status">${t ? k[t.status] : w}</div>
    </div>`;
	let o = oo(n.pipes, !0);
	return x`<div class="compact">
    <div class="drawing" style=${B({ "--shape": `${String(o.width)} / ${String(o.height)}` })}>
      ${sc(e, t, n, i, k.tank(R(r, t.tank_litres)))}
    </div>
    ${ts("minutes", null, x`${ns(t, n)}<span>${k.showerLeft}</span>`, t.entities.shower_minutes, a)}
  </div>`;
}
// src/view/full.ts
var uc = .93, dc = .05, el = 11, tl = (e, t) => `${String((t - e.x) / e.width * 100)}%`, $ = (e, t) => `${String((t - e.y) / e.height * 100)}%`;
function nl(e, t, n, r = null, i) {
	let a = x`<b>${t}</b><span>${k[e]}</span>`;
	return r === null || !i ? x`<div class="label ${e}" style=${B({ top: n })}>${a}</div>` : x`<button
    type="button"
    class="label ${e}"
    style=${B({ top: n })}
    @click=${() => {
		i(r);
	}}
  >
    ${a}
  </button>`;
}
function rl(e, t, n) {
	return x`<div class="row status ${e}">
    <ha-icon .icon=${t} aria-hidden="true"></ha-icon>
    <div>${n}</div>
  </div>`;
}
function il({ id: e, message: t, options: n, hass: r, now: i, open: a }) {
	if (t?.status !== "ok") return x`<div class="body without-data">
      <div class="tank ${n.pipes}">
        <div class="labels"></div>
        <div class="drawing">${cc(n, k.noTank)}</div>
      </div>
      <div class="info reason" role="status">${t ? k[t.status] : w}</div>
    </div>`;
	let o = oo(n.pipes);
	return x`<div class="body">
      <div class="tank ${n.pipes}">
        ${function(e, t, n, r) {
		let { profile: i, sensor: a } = t.layers, o = $(n, G(a)), s = t.tank_sensor === null ? k.noValue : ui(e, t.tank_sensor, !0);
		return x`<div class="labels">
    ${nl("top", ui(e, i[i.length - 1] ?? t.t_cold), `min(${$(n, G(uc))}, calc(${o} - var(--label-height)))`)}
    ${nl("sensor", s, o, t.entities.tank_sensor, r)}
    ${nl("bottom", ui(e, i[0] ?? t.t_cold), `max(${$(n, G(dc))}, calc(${o} + var(--label-height)))`)}
  </div>`;
	}(r, t, o, a)}
        <div class="drawing">
          ${sc(e, t, n, i, k.tank(R(r, t.tank_litres)))}
          ${function(e, t, n, r) {
		if (!ic(t, n)) return w;
		let i = es(n.heater, t.layers.unusable), a = tl(r, U + 3), o = (t, n, i) => x`<span class="coil-temperature ${t}-temperature" style=${B({
			left: a,
			top: $(r, i)
		})}
      ><span class="hidden">${k[t]} </span>${function(e, t) {
			return `${L(e, li(e, t), 0, 0)}${O.degree}`;
		}(e, n)}</span
    >`;
		return [o("flow", t.flow ?? 0, i.top - el), o("return", t.return ?? 0, i.bottom + el)];
	}(r, t, n, o)}${function(e, t, n) {
		let r = e.entities.tank_sensor;
		return r === null ? w : x`<span
    class="marker-target"
    style=${B({
			left: tl(t, W.line),
			width: tl(t, t.x + W.dot + W.radius - W.line),
			top: $(t, G(e.layers.sensor))
		})}
    @click=${() => {
			n(r);
		}}
  ></span>`;
	}(t, o, a)}
        </div>
      </div>
      <div class="info">${function(e, t, n, r) {
		let i = t.minutes_low === t.minutes_high ? w : x`<span class="range">${k.range(t.minutes_low, t.minutes_high)}</span>`;
		return x`
    ${ts("minutes", K.shower_minutes, x`${ns(t, n)}${i}<span>${k.showerLeft}</span>`, t.entities.shower_minutes, r)}
    ${ts("shower-water", K.shower_litres, x`<b>${R(e, t.shower_litres)}</b><span>${k.showerWater}</span>`, t.entities.shower_litres, r)}
    ${ts("hot-water", K.tank_litres, x`<b>${R(e, t.tank_litres)}</b><span>${k.hotWater}</span>`, t.entities.tank_litres, r)}
  `;
	}(r, t, n, a)}${function(e, t, n) {
		let r = ra(t, n);
		return x`<div class="statuses">
    ${r === "heating" ? rl("heating", K.heating, k.heating) : w}
    ${r === "recovery" ? rl("recovery", K.recovery, k.recovery) : w}
    ${ia(t, n) ? rl("shower", K.shower, k.shower) : w}
    ${t.heat_below >= .1 ? rl("heat-below", K.heatBelow, k.heatBelow(di(e, t.heat_below))) : w}
  </div>`;
	}(r, t, i)}</div>
    </div>
    ${function(e, t, n, r) {
		let i = {
			left: X(t.t_charged, n.colors),
			showers: n.colors.medium,
			other: X(t.t_cold, n.colors),
			loss: "var(--hwt-loss)"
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
		return x`<div class="use">
    <div class="title">
      <span>${k.barTitle}</span>
      <span class="since">${k.since(function(e, t, n) {
			let r = e?.locale, i = r?.language ?? "en-GB", a = ea(e), o = Date.parse(t), s = (e) => e.replace(/\s/g, "\xA0"), c = s(new Intl.DateTimeFormat(i, {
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
      ${a.filter((e) => e.value > 0).map((e) => x`<div
              class="segment ${e.part}"
              style=${B({
			width: `${String(e.share * 100)}%`,
			background: i[e.part]
		})}
            ></div>`)}
    </div>
    <div class="legend">
      ${a.map((t) => x`<div class=${t.part}>
            <i style=${B({ background: i[t.part] })}></i>${k[t.part]}
            ${di(e, t.value)}
          </div>`)}
    </div>
  </div>`;
	}(r, t, n, i)}`;
}
// src/view/styles.ts
var al = e`
  :host {
    display: block;
    height: 100%;
    /* The colours that mix a theme colour, as a plain theme colour for a browser without color-mix(). */
    --hwt-warning: var(--warning-color, #ffa600);
    --hwt-alarm: var(--error-color, #db4437);
    --hwt-loss: var(--secondary-text-color);
    --hwt-idle: var(--secondary-text-color);
    --hwt-bar-border: var(--divider-color);
  }
  .heater {
    --hwt-recovery: var(--warning-color, #ffa600);
  }
  /* A declaration with var() is not dropped where color-mix() is unknown, so the mixes need the condition. */
  @supports (color: color-mix(in oklab, red, blue)) {
    :host {
      --hwt-warning: ${a(us)};
      --hwt-alarm: ${a(ds)};
      --hwt-loss: ${a(ec)};
      --hwt-idle: ${a(tc)};
      --hwt-bar-border: color-mix(in srgb, var(--secondary-text-color) 50%, transparent);
    }
    .heater {
      --hwt-recovery: ${a(nc)};
    }
  }
  ha-card {
    box-sizing: border-box;
    height: 100%;
  }
  .name {
    padding: 16px;
  }

  /* Figures and the sensor's label are buttons when an entity is behind them. */
  button {
    margin: 0;
    padding: 0;
    border: 0;
    border-radius: 4px;
    background: none;
    font: inherit;
    color: inherit;
    cursor: pointer;
  }
  button.row {
    width: 100%;
    text-align: left;
  }
  button:focus-visible {
    outline: 2px solid var(--primary-color, #03a9f4);
    outline-offset: 2px;
  }
  .marker-target {
    position: absolute;
    height: 24px;
    margin-top: -12px;
    cursor: pointer;
  }
  .sample-note {
    margin-top: 6px;
    text-align: right;
    font-size: 12px;
    color: var(--secondary-text-color);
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
  button.label {
    text-align: right;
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
    align-items: start;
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
  .row .content {
    display: block;
    min-width: 0;
  }
  .row b {
    display: block;
    font-weight: 500;
    font-size: 18px;
    line-height: 22px;
  }
  .row .content > span {
    display: block;
    color: var(--secondary-text-color);
  }
  .row .content > span.range {
    white-space: nowrap;
  }
  .row.minutes ha-icon {
    margin-top: 7px;
  }
  .row .content > span.big {
    color: var(--primary-text-color);
    font-size: 34px;
    line-height: 1.05;
    font-weight: 500;
    white-space: nowrap;
  }
  .big small {
    font-size: 16px;
    font-weight: 400;
  }
  .row .content > span.big.warning {
    color: var(--hwt-warning);
  }
  .row .content > span.big.alarm {
    color: var(--hwt-alarm);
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
    border: 1px solid var(--hwt-bar-border);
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
    .row .content > span.big {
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

  /*
   * The compact layout fills the height that the grid gives it: the tank beside the minutes, and above them on a
   * narrow card.
   */
  .card.small {
    display: flex;
    flex-direction: column;
    box-sizing: border-box;
    height: 100%;
    min-height: 150px;
    padding: 6px 4px;
  }
  .compact {
    display: flex;
    flex: 1;
    min-height: 0;
    justify-content: center;
    gap: clamp(8px, 6cqi, 16px);
    align-items: center;
  }
  .compact .drawing {
    flex: 1 1 0;
    align-self: stretch;
    min-width: 0;
    min-height: 0;
  }
  .compact:not(.without-data) .drawing {
    flex: 0 1 auto;
    height: 100%;
    aspect-ratio: var(--shape);
  }
  .compact svg {
    position: absolute;
    inset: 0;
    height: 100%;
  }
  .compact .row {
    display: block;
    flex: 0 0 auto;
    width: auto;
    margin: 0;
    text-align: center;
  }
  .compact .row .content > span.big {
    font-size: 28px;
  }
  .compact .reason {
    flex: 1 1 0;
    min-width: 0;
  }
  .small .sample-note {
    margin-top: 2px;
    line-height: 1.2;
  }

  /* The content width of 3 columns is at most 109 px and of 6 columns at least 146 px. */
  @container (max-width: 125px) {
    .compact {
      flex-direction: column;
      gap: 4px;
      text-align: center;
    }
    .compact .drawing,
    .compact:not(.without-data) .drawing {
      flex: 1 1 0;
      align-self: stretch;
      height: auto;
      aspect-ratio: auto;
    }
    .compact .row {
      font-size: 11px;
    }
    .compact .row .content > span.big {
      font-size: 21px;
    }
    .compact .big small {
      font-size: 12px;
    }
    .compact .reason {
      flex: 0 0 auto;
      font-size: 12px;
      line-height: 1.2;
    }
    .small .sample-note {
      text-align: center;
      font-size: 11px;
    }
  }
`, 
// src/card.ts
ol, sl = "hot-water-tank-card", cl = rr.name, ll = [
	"config",
	"locale",
	"connection"
], ul = 6e4, dl = 0;
// src/index.ts
function eu(e = window) {
	let t = e.customCards ??= [];
	t.some((e) => e.type === "hot-water-tank-card") || t.push({
		type: sl,
		...rr,
		preview: !0
	});
}
nr(sl, (class extends D {
	constructor() {
		super(), this.configured = !1, this.subscription = new sa((e) => {
			this.message = e;
		}), this.drawingId = `tank-${String(++dl)}`, this.stale = !1, this.drawnAt = 0, this.day = 0, this.openDetails = (e) => {
			this.dispatchEvent(new CustomEvent("hass-more-info", {
				detail: { entityId: e },
				bubbles: !0,
				composed: !0
			}));
		}, this.options = j;
	}
	static getConfigElement() {
		return document.createElement(oi);
	}
	static getStubConfig(e) {
		return function(e) {
			let t = Object.values(e?.devices ?? {}).find((e) => e.identifiers?.some(([e]) => e === ar));
			return t ? { device_id: t.id } : {};
		}(e);
	}
	setConfig(e) {
		let { deviceId: t, options: n } = function(e) {
			let t = e.device_id;
			if (!N(t) && typeof t != "string") throw Error(A.device);
			return {
				deviceId: N(t) ? void 0 : t,
				options: {
					layout: P(e, "layout"),
					heater: P(e, "heater"),
					pipes: P(e, "pipes"),
					heating_effect: P(e, "heating_effect"),
					low_minutes: function(e) {
						if (N(e)) return j.low_minutes;
						if (typeof e != "number" || !(e >= cr.min && e <= cr.max)) throw Error(A.lowMinutes);
						return e;
					}(e.low_minutes),
					colors: function(e) {
						let t = { ...j.colors };
						if (N(e)) return t;
						if (!M(e)) throw Error(A.colors);
						for (let n of sr) {
							if (N(e[n])) continue;
							let r = F(e[n]);
							if (r === void 0) throw Error(A.color(n));
							t[n] = r;
						}
						return t;
					}(e.colors)
				}
			};
		}(e);
		this.configured && t === this.deviceId || (this.message = t === void 0 ? function(e) {
			return {
				status: "ok",
				volume: 285,
				t_charged: 57,
				t_cold: 14,
				layers: {
					unusable: .15,
					sensor: .58,
					profile: ta
				},
				tank_sensor: 54,
				heat_below: 0,
				tank_litres: 128,
				shower_litres: 230,
				shower_minutes: 31,
				minutes_low: 25,
				minutes_high: 37,
				heating: !1,
				recovery_until: null,
				flow: null,
				return: null,
				shower_until: null,
				heat: {
					since: new Date(e).toISOString(),
					left: 6.41,
					showers: 3.31,
					other: .33,
					loss: .4
				},
				entities: {
					tank_litres: null,
					shower_litres: null,
					shower_minutes: null,
					tank_sensor: null
				}
			};
		}(Date.now()) : void 0), this.configured = !0, this.deviceId = t, this.options = n, this.sync();
	}
	getGridOptions() {
		return this.options.layout === "compact" ? {
			columns: 6,
			rows: 3,
			min_columns: 3,
			min_rows: 3
		} : {
			columns: 12,
			min_columns: 12,
			rows: "auto",
			min_rows: 9
		};
	}
	getCardSize() {
		return this.options.layout === "compact" ? 3 : 9;
	}
	connectedCallback() {
		super.connectedCallback(), this.redraw(), this.sync();
	}
	disconnectedCallback() {
		super.disconnectedCallback(), clearTimeout(this.timer), this.subscription.close();
	}
	sync() {
		this.isConnected && this.subscription.follow(this.hass?.connection, this.deviceId);
	}
	shouldUpdate(e) {
		let t = this.stale;
		if (this.stale = !1, t || !this.hasUpdated || e.size !== 1 || !e.has("hass")) return !0;
		let n = e.get("hass");
		return ll.some((e) => n?.[e] !== this.hass?.[e]);
	}
	redraw() {
		this.stale = !0, this.requestUpdate();
	}
	render() {
		let { message: e, options: t } = this;
		if (!e && !this.configured) return x`<ha-card><div class="name">${cl}</div></ha-card>`;
		let n = Date.now();
		this.drawnAt = n, this.day = z(this.hass, n);
		let r = {
			id: this.drawingId,
			message: e,
			options: t,
			hass: this.hass,
			now: n,
			open: this.openDetails
		}, i = t.layout === "compact";
		return x`<ha-card>
      <div class="card ${i ? "small" : ""}">
        ${i ? lc(r) : il(r)}
        ${this.configured && this.deviceId === void 0 ? x`<div class="sample-note">${k.sample}</div>` : w}
      </div>
    </ha-card>`;
	}
	updated() {
		this.sync(), this.schedule(this.drawnAt);
	}
	schedule(e) {
		clearTimeout(this.timer);
		let { message: t } = this;
		if (t?.status !== "ok" || !this.isConnected) return;
		let n = function(e, t) {
			let n = [e.shower_until, e.recovery_until].filter((e) => e !== null).map((e) => Date.parse(e)).filter((e) => e > t);
			return n.length > 0 ? Math.min(...n) : void 0;
		}(t, e), r = Math.min(ul - e % ul, n === void 0 ? ul : n - e);
		this.timer = setTimeout(() => {
			let e = Date.now();
			n !== void 0 && e >= n || z(this.hass, e) !== this.day ? this.redraw() : this.schedule(e);
		}, r);
	}
	static #e = ol = () => (this.properties = {
		hass: { attribute: !1 },
		options: { attribute: !1 },
		message: { attribute: !1 }
	}, this.styles = al, this);
}, ol())), eu();
export { eu as registerCardPicker };

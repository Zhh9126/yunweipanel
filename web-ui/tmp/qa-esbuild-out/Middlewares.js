(() => {
  var __create = Object.create;
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __getProtoOf = Object.getPrototypeOf;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __require = /* @__PURE__ */ ((x) => typeof require !== "undefined" ? require : typeof Proxy !== "undefined" ? new Proxy(x, {
    get: (a, b) => (typeof require !== "undefined" ? require : a)[b]
  }) : x)(function(x) {
    if (typeof require !== "undefined") return require.apply(this, arguments);
    throw Error('Dynamic require of "' + x + '" is not supported');
  });
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
    }
    return to;
  };
  var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
    // If the importer is in node compatibility mode or this is not an ESM
    // file that has been converted to a CommonJS file using a Babel-
    // compatible transform (i.e. "__esModule" has not been set), then set
    // "default" to the CommonJS "module.exports" for node compatibility.
    isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
    mod
  ));

  // src/pages/Middlewares.jsx
  var import_react11 = __toESM(__require("react"), 1);
  var import_axios2 = __toESM(__require("axios"), 1);

  // node_modules/lucide-react/dist/esm/createLucideIcon.mjs
  var import_react3 = __require("react");

  // node_modules/lucide-react/dist/esm/shared/src/utils/mergeClasses.mjs
  var mergeClasses = (...classes) => classes.filter((className, index, array) => {
    return Boolean(className) && className.trim() !== "" && array.indexOf(className) === index;
  }).join(" ").trim();

  // node_modules/lucide-react/dist/esm/shared/src/utils/toKebabCase.mjs
  var toKebabCase = (string) => string.replace(/([a-z0-9])([A-Z])/g, "$1-$2").toLowerCase();

  // node_modules/lucide-react/dist/esm/shared/src/utils/toCamelCase.mjs
  var toCamelCase = (string) => string.replace(
    /^([A-Z])|[\s-_]+(\w)/g,
    (match, p1, p2) => p2 ? p2.toUpperCase() : p1.toLowerCase()
  );

  // node_modules/lucide-react/dist/esm/shared/src/utils/toPascalCase.mjs
  var toPascalCase = (string) => {
    const camelCase = toCamelCase(string);
    return camelCase.charAt(0).toUpperCase() + camelCase.slice(1);
  };

  // node_modules/lucide-react/dist/esm/Icon.mjs
  var import_react2 = __require("react");

  // node_modules/lucide-react/dist/esm/defaultAttributes.mjs
  var defaultAttributes = {
    xmlns: "http://www.w3.org/2000/svg",
    width: 24,
    height: 24,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 2,
    strokeLinecap: "round",
    strokeLinejoin: "round"
  };

  // node_modules/lucide-react/dist/esm/shared/src/utils/hasA11yProp.mjs
  var hasA11yProp = (props) => {
    for (const prop in props) {
      if (prop.startsWith("aria-") || prop === "role" || prop === "title") {
        return true;
      }
    }
    return false;
  };

  // node_modules/lucide-react/dist/esm/context.mjs
  var import_react = __require("react");
  var LucideContext = (0, import_react.createContext)({});
  var useLucideContext = () => (0, import_react.useContext)(LucideContext);

  // node_modules/lucide-react/dist/esm/Icon.mjs
  var Icon = (0, import_react2.forwardRef)(
    ({ color, size, strokeWidth, absoluteStrokeWidth, className = "", children, iconNode, ...rest }, ref) => {
      const {
        size: contextSize = 24,
        strokeWidth: contextStrokeWidth = 2,
        absoluteStrokeWidth: contextAbsoluteStrokeWidth = false,
        color: contextColor = "currentColor",
        className: contextClass = ""
      } = useLucideContext() ?? {};
      const calculatedStrokeWidth = absoluteStrokeWidth ?? contextAbsoluteStrokeWidth ? Number(strokeWidth ?? contextStrokeWidth) * 24 / Number(size ?? contextSize) : strokeWidth ?? contextStrokeWidth;
      return (0, import_react2.createElement)(
        "svg",
        {
          ref,
          ...defaultAttributes,
          width: size ?? contextSize ?? defaultAttributes.width,
          height: size ?? contextSize ?? defaultAttributes.height,
          stroke: color ?? contextColor,
          strokeWidth: calculatedStrokeWidth,
          className: mergeClasses("lucide", contextClass, className),
          ...!children && !hasA11yProp(rest) && { "aria-hidden": "true" },
          ...rest
        },
        [
          ...iconNode.map(([tag, attrs]) => (0, import_react2.createElement)(tag, attrs)),
          ...Array.isArray(children) ? children : [children]
        ]
      );
    }
  );

  // node_modules/lucide-react/dist/esm/createLucideIcon.mjs
  var createLucideIcon = (iconName, iconNode) => {
    const Component = (0, import_react3.forwardRef)(
      ({ className, ...props }, ref) => (0, import_react3.createElement)(Icon, {
        ref,
        iconNode,
        className: mergeClasses(
          `lucide-${toKebabCase(toPascalCase(iconName))}`,
          `lucide-${iconName}`,
          className
        ),
        ...props
      })
    );
    Component.displayName = toPascalCase(iconName);
    return Component;
  };

  // node_modules/lucide-react/dist/esm/icons/boxes.mjs
  var __iconNode = [
    [
      "path",
      {
        d: "M2.97 12.92A2 2 0 0 0 2 14.63v3.24a2 2 0 0 0 .97 1.71l3 1.8a2 2 0 0 0 2.06 0L12 19v-5.5l-5-3-4.03 2.42Z",
        key: "lc1i9w"
      }
    ],
    ["path", { d: "m7 16.5-4.74-2.85", key: "1o9zyk" }],
    ["path", { d: "m7 16.5 5-3", key: "va8pkn" }],
    ["path", { d: "M7 16.5v5.17", key: "jnp8gn" }],
    [
      "path",
      {
        d: "M12 13.5V19l3.97 2.38a2 2 0 0 0 2.06 0l3-1.8a2 2 0 0 0 .97-1.71v-3.24a2 2 0 0 0-.97-1.71L17 10.5l-5 3Z",
        key: "8zsnat"
      }
    ],
    ["path", { d: "m17 16.5-5-3", key: "8arw3v" }],
    ["path", { d: "m17 16.5 4.74-2.85", key: "8rfmw" }],
    ["path", { d: "M17 16.5v5.17", key: "k6z78m" }],
    [
      "path",
      {
        d: "M7.97 4.42A2 2 0 0 0 7 6.13v4.37l5 3 5-3V6.13a2 2 0 0 0-.97-1.71l-3-1.8a2 2 0 0 0-2.06 0l-3 1.8Z",
        key: "1xygjf"
      }
    ],
    ["path", { d: "M12 8 7.26 5.15", key: "1vbdud" }],
    ["path", { d: "m12 8 4.74-2.85", key: "3rx089" }],
    ["path", { d: "M12 13.5V8", key: "1io7kd" }]
  ];
  var Boxes = createLucideIcon("boxes", __iconNode);

  // node_modules/lucide-react/dist/esm/icons/circle-alert.mjs
  var __iconNode2 = [
    ["circle", { cx: "12", cy: "12", r: "10", key: "1mglay" }],
    ["line", { x1: "12", x2: "12", y1: "8", y2: "12", key: "1pkeuh" }],
    ["line", { x1: "12", x2: "12.01", y1: "16", y2: "16", key: "4dfq90" }]
  ];
  var CircleAlert = createLucideIcon("circle-alert", __iconNode2);

  // node_modules/lucide-react/dist/esm/icons/circle-check.mjs
  var __iconNode3 = [
    ["circle", { cx: "12", cy: "12", r: "10", key: "1mglay" }],
    ["path", { d: "m9 12 2 2 4-4", key: "dzmm74" }]
  ];
  var CircleCheck = createLucideIcon("circle-check", __iconNode3);

  // node_modules/lucide-react/dist/esm/icons/cloud-upload.mjs
  var __iconNode4 = [
    ["path", { d: "M12 13v8", key: "1l5pq0" }],
    ["path", { d: "M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242", key: "1pljnt" }],
    ["path", { d: "m8 17 4-4 4 4", key: "1quai1" }]
  ];
  var CloudUpload = createLucideIcon("cloud-upload", __iconNode4);

  // node_modules/lucide-react/dist/esm/icons/info.mjs
  var __iconNode5 = [
    ["circle", { cx: "12", cy: "12", r: "10", key: "1mglay" }],
    ["path", { d: "M12 16v-4", key: "1dtifu" }],
    ["path", { d: "M12 8h.01", key: "e9boi3" }]
  ];
  var Info = createLucideIcon("info", __iconNode5);

  // node_modules/lucide-react/dist/esm/icons/loader-circle.mjs
  var __iconNode6 = [["path", { d: "M21 12a9 9 0 1 1-6.219-8.56", key: "13zald" }]];
  var LoaderCircle = createLucideIcon("loader-circle", __iconNode6);

  // node_modules/lucide-react/dist/esm/icons/play.mjs
  var __iconNode7 = [
    [
      "path",
      {
        d: "M5 5a2 2 0 0 1 3.008-1.728l11.997 6.998a2 2 0 0 1 .003 3.458l-12 7A2 2 0 0 1 5 19z",
        key: "10ikf1"
      }
    ]
  ];
  var Play = createLucideIcon("play", __iconNode7);

  // node_modules/lucide-react/dist/esm/icons/plus.mjs
  var __iconNode8 = [
    ["path", { d: "M5 12h14", key: "1ays0h" }],
    ["path", { d: "M12 5v14", key: "s699le" }]
  ];
  var Plus = createLucideIcon("plus", __iconNode8);

  // node_modules/lucide-react/dist/esm/icons/refresh-cw.mjs
  var __iconNode9 = [
    ["path", { d: "M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8", key: "v9h5vc" }],
    ["path", { d: "M21 3v5h-5", key: "1q7to0" }],
    ["path", { d: "M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16", key: "3uifl3" }],
    ["path", { d: "M8 16H3v5", key: "1cv678" }]
  ];
  var RefreshCw = createLucideIcon("refresh-cw", __iconNode9);

  // node_modules/lucide-react/dist/esm/icons/rotate-cw.mjs
  var __iconNode10 = [
    ["path", { d: "M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8", key: "1p45f6" }],
    ["path", { d: "M21 3v5h-5", key: "1q7to0" }]
  ];
  var RotateCw = createLucideIcon("rotate-cw", __iconNode10);

  // node_modules/lucide-react/dist/esm/icons/server.mjs
  var __iconNode11 = [
    ["rect", { width: "20", height: "8", x: "2", y: "2", rx: "2", ry: "2", key: "ngkwjq" }],
    ["rect", { width: "20", height: "8", x: "2", y: "14", rx: "2", ry: "2", key: "iecqi9" }],
    ["line", { x1: "6", x2: "6.01", y1: "6", y2: "6", key: "16zg32" }],
    ["line", { x1: "6", x2: "6.01", y1: "18", y2: "18", key: "nzw8ys" }]
  ];
  var Server = createLucideIcon("server", __iconNode11);

  // node_modules/lucide-react/dist/esm/icons/square.mjs
  var __iconNode12 = [
    ["rect", { width: "18", height: "18", x: "3", y: "3", rx: "2", key: "afitv7" }]
  ];
  var Square = createLucideIcon("square", __iconNode12);

  // node_modules/lucide-react/dist/esm/icons/terminal.mjs
  var __iconNode13 = [
    ["path", { d: "M12 19h8", key: "baeox8" }],
    ["path", { d: "m4 17 6-6-6-6", key: "1yngyt" }]
  ];
  var Terminal = createLucideIcon("terminal", __iconNode13);

  // node_modules/lucide-react/dist/esm/icons/trash-2.mjs
  var __iconNode14 = [
    ["path", { d: "M10 11v6", key: "nco0om" }],
    ["path", { d: "M14 11v6", key: "outv1u" }],
    ["path", { d: "M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6", key: "miytrc" }],
    ["path", { d: "M3 6h18", key: "d0wm0j" }],
    ["path", { d: "M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2", key: "e791ji" }]
  ];
  var Trash2 = createLucideIcon("trash-2", __iconNode14);

  // node_modules/lucide-react/dist/esm/icons/triangle-alert.mjs
  var __iconNode15 = [
    [
      "path",
      {
        d: "m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3",
        key: "wmoenq"
      }
    ],
    ["path", { d: "M12 9v4", key: "juzpu7" }],
    ["path", { d: "M12 17h.01", key: "p32p05" }]
  ];
  var TriangleAlert = createLucideIcon("triangle-alert", __iconNode15);

  // node_modules/lucide-react/dist/esm/icons/upload.mjs
  var __iconNode16 = [
    ["path", { d: "M12 3v12", key: "1x0j5s" }],
    ["path", { d: "m17 8-5-5-5 5", key: "7q97r8" }],
    ["path", { d: "M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4", key: "ih7n3h" }]
  ];
  var Upload = createLucideIcon("upload", __iconNode16);

  // node_modules/lucide-react/dist/esm/icons/x.mjs
  var __iconNode17 = [
    ["path", { d: "M18 6 6 18", key: "1bl5f8" }],
    ["path", { d: "m6 6 12 12", key: "d8bk6v" }]
  ];
  var X = createLucideIcon("x", __iconNode17);

  // src/components/ui/Button.jsx
  var import_react4 = __toESM(__require("react"), 1);
  var VARIANT_CLASS = {
    primary: "sp-btn sp-btn--primary",
    default: "sp-btn sp-btn--default",
    danger: "sp-btn sp-btn--danger",
    text: "sp-btn sp-btn--text"
  };
  function Button({
    variant = "default",
    size = "standard",
    icon,
    disabled = false,
    loading = false,
    onClick,
    children,
    type = "button",
    className = "",
    title,
    ...rest
  }) {
    const base = VARIANT_CLASS[variant] || VARIANT_CLASS.default;
    const sizeCls = size === "compact" ? " sp-btn--compact" : "";
    const cls = `${base}${sizeCls}${className ? " " + className : ""}`;
    return /* @__PURE__ */ import_react4.default.createElement(
      "button",
      {
        type,
        className: cls,
        disabled: disabled || loading,
        onClick,
        title,
        ...rest
      },
      loading && /* @__PURE__ */ import_react4.default.createElement("span", { className: "spinner", style: { width: 14, height: 14 } }),
      !loading && icon,
      children && /* @__PURE__ */ import_react4.default.createElement("span", null, children)
    );
  }
  var Button_default = Button;

  // src/components/ui/Input.jsx
  var import_react5 = __toESM(__require("react"), 1);
  function Input({
    label,
    error,
    value,
    onChange,
    type = "text",
    placeholder,
    disabled = false,
    icon,
    className = "",
    wrapperClassName = "",
    wrapperStyle,
    id,
    ...rest
  }) {
    const inputCls = `sp-input${error ? " sp-input--error" : ""}${className ? " " + className : ""}`;
    return /* @__PURE__ */ import_react5.default.createElement("div", { className: `sp-form-group${wrapperClassName ? " " + wrapperClassName : ""}`, style: wrapperStyle }, label && /* @__PURE__ */ import_react5.default.createElement("label", { className: "sp-form-label", htmlFor: id }, label), /* @__PURE__ */ import_react5.default.createElement("div", { style: { position: "relative", display: "flex", alignItems: "center" } }, icon && /* @__PURE__ */ import_react5.default.createElement(
      "span",
      {
        style: {
          position: "absolute",
          left: 10,
          display: "inline-flex",
          color: "var(--sp-text-muted)",
          pointerEvents: "none"
        }
      },
      icon
    ), /* @__PURE__ */ import_react5.default.createElement(
      "input",
      {
        id,
        type,
        className: inputCls,
        value,
        onChange,
        placeholder,
        disabled,
        style: icon ? { paddingLeft: 34 } : void 0,
        ...rest
      }
    )), error && /* @__PURE__ */ import_react5.default.createElement("div", { className: "sp-input-hint sp-input-hint--error" }, error));
  }
  var Input_default = Input;

  // src/components/ui/Card.jsx
  var import_react6 = __toESM(__require("react"), 1);
  function Card({
    title,
    actions,
    children,
    padding,
    className = "",
    bodyClassName = "",
    ...rest
  }) {
    const hasHeader = title !== void 0 || actions !== void 0;
    return /* @__PURE__ */ import_react6.default.createElement("div", { className: `sp-card${className ? " " + className : ""}`, ...rest }, hasHeader && /* @__PURE__ */ import_react6.default.createElement("div", { className: "sp-card__header" }, title !== void 0 && /* @__PURE__ */ import_react6.default.createElement("div", { className: "sp-card__title" }, title), actions !== void 0 && /* @__PURE__ */ import_react6.default.createElement("div", { className: "sp-card__actions" }, actions)), /* @__PURE__ */ import_react6.default.createElement(
      "div",
      {
        className: `sp-card__body${bodyClassName ? " " + bodyClassName : ""}`,
        style: padding !== void 0 ? { padding } : void 0
      },
      children
    ));
  }
  var Card_default = Card;

  // src/components/ui/Modal.jsx
  var import_react7 = __toESM(__require("react"), 1);
  function Modal({
    open,
    title,
    onClose,
    width = 520,
    footer,
    children,
    closeOnOverlay = true
  }) {
    (0, import_react7.useEffect)(() => {
      if (!open) return void 0;
      const onKey = (e) => {
        if (e.key === "Escape") {
          if (onClose) onClose();
        }
      };
      window.addEventListener("keydown", onKey);
      return () => window.removeEventListener("keydown", onKey);
    }, [open, onClose]);
    if (!open) return null;
    return /* @__PURE__ */ import_react7.default.createElement(
      "div",
      {
        className: "sp-modal-overlay",
        onMouseDown: (e) => {
          if (closeOnOverlay && e.target === e.currentTarget && onClose) onClose();
        }
      },
      /* @__PURE__ */ import_react7.default.createElement("div", { className: "sp-modal", style: { width }, role: "dialog", "aria-modal": "true" }, /* @__PURE__ */ import_react7.default.createElement("div", { className: "sp-modal__header" }, /* @__PURE__ */ import_react7.default.createElement("div", { className: "sp-modal__title" }, title), /* @__PURE__ */ import_react7.default.createElement("button", { className: "sp-modal__close", onClick: onClose, "aria-label": "\u5173\u95ED", type: "button" }, /* @__PURE__ */ import_react7.default.createElement(X, { size: 18 }))), /* @__PURE__ */ import_react7.default.createElement("div", { className: "sp-modal__body" }, children), footer && /* @__PURE__ */ import_react7.default.createElement("div", { className: "sp-modal__footer" }, footer))
    );
  }
  var Modal_default = Modal;

  // src/components/ui/ConfirmDialog.jsx
  var import_react8 = __toESM(__require("react"), 1);
  function ConfirmDialog({
    open,
    title,
    message,
    danger = false,
    confirmText = "\u786E\u8BA4",
    cancelText = "\u53D6\u6D88",
    onConfirm,
    onCancel,
    width = 400
  }) {
    (0, import_react8.useEffect)(() => {
      if (!open) return void 0;
      const onKey = (e) => {
        if (e.key === "Escape") {
          if (onCancel) onCancel();
        }
      };
      window.addEventListener("keydown", onKey);
      return () => window.removeEventListener("keydown", onKey);
    }, [open, onCancel]);
    if (!open) return null;
    return /* @__PURE__ */ import_react8.default.createElement(
      "div",
      {
        className: "sp-confirm-overlay",
        onMouseDown: (e) => {
          if (e.target === e.currentTarget && onCancel) onCancel();
        }
      },
      /* @__PURE__ */ import_react8.default.createElement("div", { className: "sp-confirm", style: { width }, role: "alertdialog", "aria-modal": "true" }, /* @__PURE__ */ import_react8.default.createElement("div", { className: "sp-confirm__header" }, danger ? /* @__PURE__ */ import_react8.default.createElement("span", { className: "sp-confirm__icon sp-confirm__icon--danger" }, /* @__PURE__ */ import_react8.default.createElement(TriangleAlert, { size: 18 })) : /* @__PURE__ */ import_react8.default.createElement("span", { className: "sp-confirm__icon sp-confirm__icon--info" }, /* @__PURE__ */ import_react8.default.createElement(Info, { size: 18 })), /* @__PURE__ */ import_react8.default.createElement("div", { className: "sp-confirm__title" }, title)), /* @__PURE__ */ import_react8.default.createElement("div", { className: "sp-confirm__message" }, message), /* @__PURE__ */ import_react8.default.createElement("div", { className: "sp-confirm__footer" }, /* @__PURE__ */ import_react8.default.createElement("button", { type: "button", className: "sp-btn sp-btn--default", onClick: onCancel }, cancelText), /* @__PURE__ */ import_react8.default.createElement(
        "button",
        {
          type: "button",
          className: `sp-btn ${danger ? "sp-btn--danger" : "sp-btn--primary"}`,
          onClick: onConfirm
        },
        confirmText
      )))
    );
  }
  var ConfirmDialog_default = ConfirmDialog;

  // src/components/ui/StatusBadge.jsx
  var import_react9 = __toESM(__require("react"), 1);
  var STATUS_MAP = {
    running: { cls: "sp-badge--success", text: "\u8FD0\u884C\u4E2D" },
    success: { cls: "sp-badge--success", text: "\u6210\u529F" },
    stopped: { cls: "sp-badge--default", text: "\u5DF2\u505C\u6B62" },
    deploying: { cls: "sp-badge--warning", text: "\u90E8\u7F72\u4E2D" },
    error: { cls: "sp-badge--error", text: "\u9519\u8BEF" },
    deleted: { cls: "sp-badge--default", text: "\u5DF2\u5220\u9664" },
    warning: { cls: "sp-badge--warning", text: "\u8B66\u544A" },
    info: { cls: "sp-badge--info", text: "\u4FE1\u606F" },
    pending: { cls: "sp-badge--warning", text: "\u7B49\u5F85\u4E2D" }
  };
  function StatusBadge({ status, text }) {
    const map = STATUS_MAP[status] || STATUS_MAP.info;
    return /* @__PURE__ */ import_react9.default.createElement("span", { className: `sp-badge ${map.cls}` }, text || map.text);
  }
  var StatusBadge_default = StatusBadge;

  // src/constants/middlewareTypes.js
  var MIDDLEWARE_TYPES = [
    {
      type: "nginx",
      label: "Nginx",
      category: "service",
      defaultVersion: "1.22.0",
      defaultPort: 80,
      resourceGlob: "nginx-*.tar.gz",
      install: "compile"
    },
    {
      type: "redis",
      label: "Redis",
      category: "service",
      defaultVersion: "6.2.6",
      defaultPort: 6379,
      resourceGlob: "redis-*.tar.gz",
      install: "compile"
    },
    {
      type: "mongo",
      label: "MongoDB",
      category: "service",
      defaultVersion: "5.0.8",
      defaultPort: 27017,
      resourceGlob: "mongodb-linux-x86_64-*.tgz",
      install: "extract"
    },
    {
      type: "minio",
      label: "MinIO",
      category: "service",
      defaultVersion: "RELEASE.2022-02-05",
      defaultPort: 9e3,
      consolePort: 9001,
      resourceGlob: "minio",
      install: "binary"
    },
    {
      type: "tomcat",
      label: "Tomcat",
      category: "service",
      defaultVersion: "10.0.23",
      defaultPort: 8080,
      resourceGlob: "apache-tomcat-*.tar.gz",
      install: "extract",
      tomcatVersions: ["8.5.81", "9.0.65", "10.0.23"]
    },
    {
      type: "jdk",
      label: "JDK",
      category: "runtime",
      defaultVersion: "11.0.13",
      resourceGlob: "jdk-*linux-x64*.tar.gz",
      install: "extract"
    },
    {
      type: "nodejs",
      label: "Node.js",
      category: "runtime",
      defaultVersion: "16.14.0",
      resourceGlob: "node-v*-linux-x64.tar.xz",
      install: "extract"
    },
    {
      type: "python",
      label: "Python",
      category: "runtime",
      defaultVersion: "3.10.2",
      resourceGlob: "Python-*.tgz",
      install: "compile"
    }
  ];
  var MIDDLEWARE_META = MIDDLEWARE_TYPES.reduce((acc, item) => {
    acc[item.type] = item;
    return acc;
  }, {});
  var TYPE_LABEL = MIDDLEWARE_TYPES.reduce((acc, item) => {
    acc[item.type] = item.label;
    return acc;
  }, {});
  var isServiceType = (type) => MIDDLEWARE_META[type]?.category === "service";
  var isRuntimeType = (type) => MIDDLEWARE_META[type]?.category === "runtime";
  var softwarePathDefault = (type, name) => `/opt/service-panel/middleware/${type}-${name}`;
  var dataDirDefault = (type, name) => `${softwarePathDefault(type, name)}/data`;

  // src/components/middleware/ResourceUploader.jsx
  var import_react10 = __toESM(__require("react"), 1);
  var import_axios = __toESM(__require("axios"), 1);

  // src/utils/parseMiddlewareVersion.js
  var VERSION_PATTERNS = {
    nginx: /nginx-(\d+\.\d+\.\d+)/,
    redis: /redis-(\d+\.\d+\.\d+)/,
    mongo: /mongodb-linux-x86_64-(\d+\.\d+\.\d+)/,
    tomcat: /apache-tomcat-(\d+\.\d+\.\d+)/,
    nodejs: /node-v(\d+\.\d+\.\d+)/,
    python: /Python-(\d+\.\d+\.\d+)/,
    minio: /(RELEASE\.[\d.\-]+|RELEASE\.[\w\-]+)/,
    jdk: /jdk-(\d[\d._]*\d)/
  };
  function parsePackageVersion(type, filename) {
    if (!filename) return null;
    const pattern = VERSION_PATTERNS[type];
    if (!pattern) return null;
    const match = filename.match(pattern);
    if (!match) return null;
    let version = match[1];
    if (type === "jdk") {
      version = version.replace(/_/g, ".");
      const seg = version.match(/^(\d+(?:\.\d+)*)/);
      if (seg) version = seg[1];
    }
    return version;
  }

  // src/components/middleware/ResourceUploader.jsx
  var API_URL = "/api";
  function ResourceUploader({ type, version, onUploaded, onVersionParsed, compact = false }) {
    const [file, setFile] = (0, import_react10.useState)(null);
    const [uploading, setUploading] = (0, import_react10.useState)(false);
    const [msg, setMsg] = (0, import_react10.useState)(null);
    const inputRef = (0, import_react10.useRef)(null);
    const handleFileChange = (e) => {
      setMsg(null);
      const f = e.target.files && e.target.files[0];
      setFile(f || null);
      if (f && type && onVersionParsed) {
        const parsed = parsePackageVersion(type, f.name);
        if (parsed) onVersionParsed(parsed);
      }
    };
    const handleUpload = async () => {
      if (!type || !version) {
        setMsg({ type: "err", text: "\u8BF7\u5148\u9009\u62E9\u7C7B\u578B\u4E0E\u7248\u672C" });
        return;
      }
      if (!file) {
        setMsg({ type: "err", text: "\u8BF7\u9009\u62E9\u5B89\u88C5\u5305\u6587\u4EF6" });
        return;
      }
      setUploading(true);
      setMsg(null);
      try {
        const form = new FormData();
        form.append("type", type);
        form.append("version", version);
        form.append("file", file);
        const res = await import_axios.default.post(`${API_URL}/middleware/resources`, form, {
          headers: { "Content-Type": "multipart/form-data" }
        });
        if (res.data && res.data.code === 0) {
          setMsg({ type: "ok", text: `\u5DF2\u4E0A\u4F20 ${file.name}` });
          if (onUploaded) onUploaded(res.data.data);
          setFile(null);
          if (inputRef.current) inputRef.current.value = "";
        } else {
          setMsg({ type: "err", text: res.data?.message || "\u4E0A\u4F20\u5931\u8D25" });
        }
      } catch (e) {
        setMsg({
          type: "err",
          text: e.response?.data?.message || e.message || "\u4E0A\u4F20\u5931\u8D25"
        });
      } finally {
        setUploading(false);
      }
    };
    return /* @__PURE__ */ import_react10.default.createElement(
      "div",
      {
        style: {
          border: "1px dashed var(--sp-border, #cbd5e1)",
          borderRadius: "var(--sp-radius-md)",
          padding: "var(--sp-space-md)",
          background: "var(--sp-bg-subtle, #f8fafc)"
        }
      },
      /* @__PURE__ */ import_react10.default.createElement(
        "div",
        {
          style: {
            display: "flex",
            alignItems: "center",
            gap: 8,
            fontSize: "var(--sp-fs-sm)",
            color: "var(--sp-text-secondary)",
            marginBottom: 8
          }
        },
        /* @__PURE__ */ import_react10.default.createElement(Upload, { size: 15 }),
        /* @__PURE__ */ import_react10.default.createElement("span", null, "\u4E0A\u4F20\u5B89\u88C5\u5305\uFF08", type || "?", " / ", version || "?", "\uFF09\uFF1A", /* @__PURE__ */ import_react10.default.createElement("code", { style: { marginLeft: 4, fontSize: "var(--sp-fs-xs)" } }, META_GLOB(type)))
      ),
      /* @__PURE__ */ import_react10.default.createElement("div", { style: { display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" } }, /* @__PURE__ */ import_react10.default.createElement(
        "input",
        {
          ref: inputRef,
          type: "file",
          onChange: handleFileChange,
          style: { fontSize: "var(--sp-fs-sm)", maxWidth: 260 }
        }
      ), /* @__PURE__ */ import_react10.default.createElement(
        Button_default,
        {
          size: compact ? "compact" : "default",
          variant: "primary",
          icon: uploading ? /* @__PURE__ */ import_react10.default.createElement(LoaderCircle, { size: 14, className: "sp-spin" }) : /* @__PURE__ */ import_react10.default.createElement(Upload, { size: 14 }),
          disabled: uploading,
          onClick: handleUpload
        },
        uploading ? "\u4E0A\u4F20\u4E2D\u2026" : "\u4E0A\u4F20"
      ), msg?.type === "ok" && /* @__PURE__ */ import_react10.default.createElement("span", { style: { display: "inline-flex", alignItems: "center", gap: 4, color: "var(--sp-success)", fontSize: "var(--sp-fs-sm)" } }, /* @__PURE__ */ import_react10.default.createElement(CircleCheck, { size: 14 }), " ", msg.text), msg?.type === "err" && /* @__PURE__ */ import_react10.default.createElement("span", { style: { display: "inline-flex", alignItems: "center", gap: 4, color: "var(--sp-error)", fontSize: "var(--sp-fs-sm)" } }, /* @__PURE__ */ import_react10.default.createElement(CircleAlert, { size: 14 }), " ", msg.text))
    );
  }
  function META_GLOB(type) {
    const map = {
      nginx: "nginx-*.tar.gz",
      redis: "redis-*.tar.gz",
      mongo: "mongodb-linux-x86_64-*.tgz",
      minio: "minio",
      tomcat: "apache-tomcat-*.tar.gz",
      jdk: "jdk-*linux-x64*.tar.gz",
      nodejs: "node-v*-linux-x64.tar.xz",
      python: "Python-*.tgz"
    };
    return map[type] || "\u5B89\u88C5\u5305";
  }

  // src/pages/Middlewares.jsx
  var API_URL2 = "/api";
  var EMPTY_TARGET = { host: "", ssh_port: 22, username: "root", password: "", deploy_path: "", auth_type: "password" };
  function formatBytes(b) {
    if (b == null || b === "") return "-";
    const n = Number(b);
    if (Number.isNaN(n) || n < 0) return "-";
    if (n < 1024) return `${n} B`;
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
    if (n < 1024 * 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} MB`;
    return `${(n / 1024 / 1024 / 1024).toFixed(1)} GB`;
  }
  var EMPTY_FORM = {
    type: "nginx",
    name: "",
    version: "",
    // 版本不再预填默认值；选类型后由安装包文件名自动识别（R2）
    port: 80,
    data_dir: "",
    // P1-4 / P1-5：高级安装路径（可选；留空则后端按 <type>-<name> 自动计算默认值）
    package_path: "",
    dependency_package_path: "",
    software_path: "",
    systemd_enabled: true,
    // 开机自启（systemctl enable）
    auto_start: true,
    // 部署后自动启动（systemctl start / nohup）
    redis_password: "123456",
    mongo_username: "",
    mongo_password: "",
    minio_user: "minioadmin",
    minio_password: "minioadmin",
    console_port: 9001,
    jdk_home: "",
    targetMode: "manual",
    // 'local' | 'server' | 'manual'
    serverId: "",
    targets: [{ ...EMPTY_TARGET }]
  };
  function Middlewares() {
    const [instances, setInstances] = (0, import_react11.useState)([]);
    const [loading, setLoading] = (0, import_react11.useState)(true);
    const [error, setError] = (0, import_react11.useState)("");
    const [deployOpen, setDeployOpen] = (0, import_react11.useState)(false);
    const [form, setForm] = (0, import_react11.useState)(EMPTY_FORM);
    const [formError, setFormError] = (0, import_react11.useState)("");
    const [logsOpen, setLogsOpen] = (0, import_react11.useState)(false);
    const [logTitle, setLogTitle] = (0, import_react11.useState)("");
    const [currentLogs, setCurrentLogs] = (0, import_react11.useState)("");
    const [deleteTarget, setDeleteTarget] = (0, import_react11.useState)(null);
    const [systemdStatus, setSystemdStatus] = (0, import_react11.useState)("unknown");
    const [resourceReady, setResourceReady] = (0, import_react11.useState)(false);
    const [checkingResource, setCheckingResource] = (0, import_react11.useState)(false);
    const [servers, setServers] = (0, import_react11.useState)([]);
    const meta = MIDDLEWARE_META[form.type] || {};
    const runtime = isRuntimeType(form.type);
    const checkPreflight = (0, import_react11.useCallback)(async () => {
      try {
        const params = new URLSearchParams();
        if (form.targetMode === "local") {
          params.append("server_id", "");
        } else if (form.targetMode === "server" && form.serverId) {
          params.append("server_id", form.serverId);
        }
        if (form.type) params.append("type", form.type);
        if (form.version) params.append("version", form.version);
        if (form.name) params.append("name", form.name);
        if (form.port && !runtime) params.append("port", form.port);
        const res = await import_axios2.default.get(`${API_URL2}/middleware/preflight?${params.toString()}`);
        if (res.data && res.data.code === 0) {
          const d = res.data.data || {};
          setSystemdStatus(d.systemd_available ? "available" : "unavailable");
          setForm((f) => ({
            ...f,
            software_path: f.software_path || d.software_path_default || "",
            data_dir: f.data_dir || d.data_dir_default || ""
          }));
        } else {
          setSystemdStatus("unknown");
        }
      } catch (e) {
        setSystemdStatus("unknown");
      }
    }, [form.targetMode, form.serverId, form.type, form.version, form.name, form.port, runtime]);
    const checkResource = (0, import_react11.useCallback)(async () => {
      if (!form.type || !form.version) {
        setResourceReady(false);
        return;
      }
      setCheckingResource(true);
      try {
        const res = await import_axios2.default.get(
          `${API_URL2}/middleware/resources?type=${encodeURIComponent(form.type)}&version=${encodeURIComponent(form.version)}`
        );
        if (res.data && res.data.code === 0) {
          const list = res.data.data || [];
          setResourceReady(Array.isArray(list) && list.length > 0);
        } else {
          setResourceReady(false);
        }
      } catch (e) {
        setResourceReady(false);
      } finally {
        setCheckingResource(false);
      }
    }, [form.type, form.version]);
    (0, import_react11.useEffect)(() => {
      import_axios2.default.get(`${API_URL2}/servers`).then((r) => setServers(r.data || [])).catch(() => setServers([]));
    }, []);
    (0, import_react11.useEffect)(() => {
      if (deployOpen) {
        setSystemdStatus("unknown");
        checkPreflight();
        checkResource();
      }
    }, [deployOpen, checkPreflight, checkResource]);
    const fetchList = (0, import_react11.useCallback)(async () => {
      setLoading(true);
      try {
        const res = await import_axios2.default.get(`${API_URL2}/middleware`);
        if (res.data && res.data.code === 0) {
          setInstances(res.data.data || []);
        } else {
          setError(res.data?.message || "\u52A0\u8F7D\u5931\u8D25");
        }
      } catch (e) {
        setError(e.response?.data?.message || e.response?.data?.detail || e.message || "\u52A0\u8F7D\u5931\u8D25");
      } finally {
        setLoading(false);
      }
    }, []);
    (0, import_react11.useEffect)(() => {
      fetchList();
    }, [fetchList]);
    const updateInstance = (data) => {
      setInstances((prev) => {
        const idx = prev.findIndex((i) => i.id === data.id);
        if (idx === -1) return [data, ...prev];
        const next = [...prev];
        next[idx] = data;
        return next;
      });
    };
    const handleTypeChange = (type) => {
      const m = MIDDLEWARE_META[type] || {};
      setForm((f) => ({
        ...f,
        type,
        // 不再强制写死 defaultVersion 到版本输入框；版本留空，
        // 待用户上传安装包时按文件名自动识别（R2），或手动填写。
        version: "",
        port: m.defaultPort != null ? m.defaultPort : "",
        console_port: m.consolePort != null ? m.consolePort : "",
        // 切换类型时重置高级路径（留空 → 后端按 <type>-<name> 计算默认）
        data_dir: "",
        package_path: "",
        dependency_package_path: "",
        software_path: ""
      }));
      setResourceReady(false);
    };
    const addTarget = () => setForm((f) => ({ ...f, targets: [...f.targets, { ...EMPTY_TARGET }] }));
    const removeTarget = (idx) => setForm((f) => ({ ...f, targets: f.targets.filter((_, i) => i !== idx) }));
    const updateTarget = (idx, field, value) => setForm((f) => ({ ...f, targets: f.targets.map((t, i) => i === idx ? { ...t, [field]: value } : t) }));
    const handleDeploy = async () => {
      setFormError("");
      if (!form.name.trim()) {
        setFormError("\u8BF7\u586B\u5199\u5B9E\u4F8B\u540D\u79F0");
        return;
      }
      if (!resourceReady) {
        setFormError(`\u8BF7\u5148\u4E0A\u4F20 ${form.type} ${form.version} \u7684\u5B89\u88C5\u5305`);
        return;
      }
      if (form.targetMode === "server" && !form.serverId) {
        setFormError("\u8BF7\u9009\u62E9\u4E00\u53F0\u5DF2\u767B\u8BB0\u670D\u52A1\u5668");
        return;
      }
      const extra = {};
      if (form.type === "redis") extra.redis_password = form.redis_password;
      if (form.type === "mongo") {
        if (form.mongo_username) extra.mongo_username = form.mongo_username;
        if (form.mongo_password) extra.mongo_password = form.mongo_password;
      }
      if (form.type === "minio") {
        extra.minio_user = form.minio_user;
        extra.minio_password = form.minio_password;
        if (form.console_port) extra.console_port = Number(form.console_port);
      }
      if (form.type === "tomcat" && form.jdk_home.trim()) {
        extra.jdk_home = form.jdk_home.trim();
      }
      const basePayload = {
        type: form.type,
        name: form.name.trim(),
        version: form.version,
        port: form.port === "" || form.port == null ? null : Number(form.port),
        data_dir: form.data_dir || void 0,
        extra_config: extra
      };
      let payload;
      if (form.targetMode === "local") {
        payload = { ...basePayload, server_id: null };
      } else if (form.targetMode === "server") {
        payload = { ...basePayload, server_id: Number(form.serverId) };
      } else {
        const targets = form.targets.filter((t) => (t.host || "").trim()).map((t) => ({
          host: (t.host || "").trim(),
          ssh_port: t.ssh_port ? Number(t.ssh_port) : 22,
          username: t.username || "root",
          password: t.password || void 0,
          auth_type: "password",
          deploy_path: t.deploy_path || void 0,
          // P1-4 / P1-5：高级安装路径（可选，留空则后端按 <type>-<name> 计算默认）
          package_path: form.package_path?.trim() || void 0,
          dependency_package_path: form.dependency_package_path?.trim() || void 0,
          software_path: form.software_path?.trim() || void 0,
          data_dir: form.data_dir?.trim() || void 0
        }));
        if (targets.length === 0) {
          setFormError("\u8BF7\u81F3\u5C11\u586B\u5199\u4E00\u4E2A\u76EE\u6807\u4E3B\u673A IP");
          return;
        }
        payload = { ...basePayload, targets };
      }
      try {
        const res = await import_axios2.default.post(`${API_URL2}/middleware/deploy`, payload);
        if (res.data && res.data.code === 0) {
          setDeployOpen(false);
          setForm(EMPTY_FORM);
          setResourceReady(false);
          fetchList();
          const data = res.data.data;
          const first = Array.isArray(data) ? data[0] : data;
          if (first && first.id != null) {
            openLogs({ id: first.id, name: first.name || form.name.trim() });
          }
        } else {
          setFormError(res.data?.message || "\u90E8\u7F72\u5931\u8D25");
        }
      } catch (e) {
        setFormError(e.response?.data?.message || e.response?.data?.detail || e.message || "\u90E8\u7F72\u5931\u8D25");
      }
    };
    const doAction = async (id, action) => {
      setError("");
      try {
        const isGet = action === "status";
        const res = isGet ? await import_axios2.default.get(`${API_URL2}/middleware/${id}/${action}`) : await import_axios2.default.post(`${API_URL2}/middleware/${id}/${action}`);
        if (res.data && res.data.code === 0) {
          updateInstance(res.data.data);
        } else {
          setError(res.data?.message || "\u64CD\u4F5C\u5931\u8D25");
        }
      } catch (e) {
        setError(e.response?.data?.message || e.response?.data?.detail || e.message || "\u64CD\u4F5C\u5931\u8D25");
      }
    };
    const openLogs = async (inst) => {
      setError("");
      try {
        const res = await import_axios2.default.get(`${API_URL2}/middleware/${inst.id}/logs?tail=200`);
        if (res.data && res.data.code === 0) {
          setCurrentLogs(res.data.data?.logs || "(\u65E0\u65E5\u5FD7\u8F93\u51FA)");
          setLogTitle(`${inst.name} \u65E5\u5FD7`);
          setLogsOpen(true);
        } else {
          setError(res.data?.message || "\u8BFB\u53D6\u65E5\u5FD7\u5931\u8D25");
        }
      } catch (e) {
        setError(e.response?.data?.message || e.response?.data?.detail || e.message || "\u8BFB\u53D6\u65E5\u5FD7\u5931\u8D25");
      }
    };
    const confirmDelete = async () => {
      if (!deleteTarget) return;
      setError("");
      try {
        await import_axios2.default.delete(`${API_URL2}/middleware/${deleteTarget.id}`);
        setInstances((prev) => prev.filter((i) => i.id !== deleteTarget.id));
      } catch (e) {
        setError(e.response?.data?.message || e.response?.data?.detail || e.message || "\u5220\u9664\u5931\u8D25");
      } finally {
        setDeleteTarget(null);
      }
    };
    return /* @__PURE__ */ import_react11.default.createElement("div", null, /* @__PURE__ */ import_react11.default.createElement("div", { className: "sp-page-header" }, /* @__PURE__ */ import_react11.default.createElement("h1", { className: "sp-page-title" }, "\u4E2D\u95F4\u4EF6"), /* @__PURE__ */ import_react11.default.createElement("div", { className: "sp-page-actions" }, /* @__PURE__ */ import_react11.default.createElement(Button_default, { variant: "primary", icon: /* @__PURE__ */ import_react11.default.createElement(Plus, { size: 16 }), onClick: () => {
      setForm(EMPTY_FORM);
      setFormError("");
      setResourceReady(false);
      setDeployOpen(true);
    } }, "\u90E8\u7F72\u4E2D\u95F4\u4EF6"), /* @__PURE__ */ import_react11.default.createElement(Button_default, { variant: "default", icon: /* @__PURE__ */ import_react11.default.createElement(RefreshCw, { size: 16 }), onClick: fetchList }, "\u5237\u65B0"))), error && /* @__PURE__ */ import_react11.default.createElement("div", { style: { display: "flex", alignItems: "center", gap: 8, color: "var(--sp-error)", background: "var(--sp-error-light)", border: "1px solid var(--sp-error)", borderRadius: "var(--sp-radius-md)", padding: "8px 12px", marginBottom: "var(--sp-space-md)", fontSize: "var(--sp-fs-sm)" } }, /* @__PURE__ */ import_react11.default.createElement(CircleAlert, { size: 16 }), /* @__PURE__ */ import_react11.default.createElement("span", null, error)), loading ? /* @__PURE__ */ import_react11.default.createElement("div", { className: "loading" }, "\u52A0\u8F7D\u4E2D...") : instances.length === 0 ? /* @__PURE__ */ import_react11.default.createElement(Card_default, null, /* @__PURE__ */ import_react11.default.createElement("div", { style: { textAlign: "center", color: "var(--sp-text-muted)", padding: "var(--sp-space-xl)" } }, /* @__PURE__ */ import_react11.default.createElement(Boxes, { size: 40, style: { marginBottom: 12, opacity: 0.6 } }), /* @__PURE__ */ import_react11.default.createElement("div", null, "\u6682\u65E0\u4E2D\u95F4\u4EF6\u5B9E\u4F8B\uFF0C\u70B9\u51FB\u300C\u90E8\u7F72\u4E2D\u95F4\u4EF6\u300D\u5F00\u59CB\u3002"))) : /* @__PURE__ */ import_react11.default.createElement("div", { className: "card-grid" }, instances.map((inst) => {
      const isRuntime = isRuntimeType(inst.type);
      const isService = isServiceType(inst.type);
      return /* @__PURE__ */ import_react11.default.createElement(Card_default, { key: inst.id, bodyClassName: "" }, /* @__PURE__ */ import_react11.default.createElement("div", { style: { display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "var(--sp-space-md)" } }, /* @__PURE__ */ import_react11.default.createElement("div", { style: { display: "flex", alignItems: "center", gap: 8 } }, /* @__PURE__ */ import_react11.default.createElement(Boxes, { size: 20, style: { color: "var(--sp-primary)" } }), /* @__PURE__ */ import_react11.default.createElement("strong", { style: { fontSize: "var(--sp-fs-md)", color: "var(--sp-text-primary)" } }, inst.name), /* @__PURE__ */ import_react11.default.createElement("span", { className: "sp-badge sp-badge--info" }, TYPE_LABEL[inst.type] || inst.type), isRuntime && /* @__PURE__ */ import_react11.default.createElement("span", { className: "sp-badge sp-badge--muted" }, "runtime")), /* @__PURE__ */ import_react11.default.createElement(StatusBadge_default, { status: inst.status })), /* @__PURE__ */ import_react11.default.createElement("div", { style: { display: "grid", gridTemplateColumns: "auto 1fr", gap: "4px 12px", fontSize: "var(--sp-fs-sm)", color: "var(--sp-text-secondary)", marginBottom: "var(--sp-space-md)" } }, /* @__PURE__ */ import_react11.default.createElement("span", null, "\u7248\u672C"), /* @__PURE__ */ import_react11.default.createElement("span", { style: { color: "var(--sp-text-primary)" } }, inst.version), isService && /* @__PURE__ */ import_react11.default.createElement(import_react11.default.Fragment, null, /* @__PURE__ */ import_react11.default.createElement("span", null, "\u7AEF\u53E3"), /* @__PURE__ */ import_react11.default.createElement("span", { style: { color: "var(--sp-text-primary)" } }, inst.port, inst.console_port ? ` / \u63A7\u5236\u53F0 ${inst.console_port}` : "")), /* @__PURE__ */ import_react11.default.createElement("span", null, "\u76EE\u6807\u4E3B\u673A"), /* @__PURE__ */ import_react11.default.createElement("span", { style: { color: "var(--sp-text-primary)" } }, inst.host || "\u672C\u673A"), /* @__PURE__ */ import_react11.default.createElement("span", null, "\u6570\u636E\u76EE\u5F55"), /* @__PURE__ */ import_react11.default.createElement("span", { style: { color: "var(--sp-text-primary)", wordBreak: "break-all" } }, inst.data_dir), inst.install_prefix && /* @__PURE__ */ import_react11.default.createElement(import_react11.default.Fragment, null, /* @__PURE__ */ import_react11.default.createElement("span", null, "\u5B89\u88C5\u524D\u7F00"), /* @__PURE__ */ import_react11.default.createElement("span", { style: { color: "var(--sp-text-primary)", wordBreak: "break-all" } }, inst.install_prefix)), isService && inst.pid != null && /* @__PURE__ */ import_react11.default.createElement(import_react11.default.Fragment, null, /* @__PURE__ */ import_react11.default.createElement("span", null, "PID"), /* @__PURE__ */ import_react11.default.createElement("span", { style: { color: "var(--sp-text-primary)" } }, inst.pid)), isService && inst.uptime && /* @__PURE__ */ import_react11.default.createElement(import_react11.default.Fragment, null, /* @__PURE__ */ import_react11.default.createElement("span", null, "\u8FD0\u884C\u65F6\u957F"), /* @__PURE__ */ import_react11.default.createElement("span", { style: { color: "var(--sp-text-primary)" } }, inst.uptime)), isService && inst.memory_bytes != null && /* @__PURE__ */ import_react11.default.createElement(import_react11.default.Fragment, null, /* @__PURE__ */ import_react11.default.createElement("span", null, "\u5185\u5B58"), /* @__PURE__ */ import_react11.default.createElement("span", { style: { color: "var(--sp-text-primary)" } }, formatBytes(inst.memory_bytes))), isService && inst.cpu_percent != null && /* @__PURE__ */ import_react11.default.createElement(import_react11.default.Fragment, null, /* @__PURE__ */ import_react11.default.createElement("span", null, "CPU"), /* @__PURE__ */ import_react11.default.createElement("span", { style: { color: "var(--sp-text-primary)" } }, inst.cpu_percent, "%")), isService && inst.enabled != null && /* @__PURE__ */ import_react11.default.createElement(import_react11.default.Fragment, null, /* @__PURE__ */ import_react11.default.createElement("span", null, "\u5F00\u673A\u81EA\u542F"), /* @__PURE__ */ import_react11.default.createElement("span", { className: `sp-badge ${inst.enabled ? "sp-badge--success" : "sp-badge--warning"}`, style: { justifySelf: "start" } }, inst.enabled ? "\u662F" : "\u5426"))), /* @__PURE__ */ import_react11.default.createElement("div", { style: { display: "flex", flexWrap: "wrap", gap: 6 } }, isService && /* @__PURE__ */ import_react11.default.createElement(import_react11.default.Fragment, null, /* @__PURE__ */ import_react11.default.createElement(Button_default, { size: "compact", variant: "default", icon: /* @__PURE__ */ import_react11.default.createElement(Play, { size: 14 }), onClick: () => doAction(inst.id, "start"), disabled: inst.status === "running" || inst.status === "deploying" }, "\u542F\u52A8"), /* @__PURE__ */ import_react11.default.createElement(Button_default, { size: "compact", variant: "default", icon: /* @__PURE__ */ import_react11.default.createElement(Square, { size: 14 }), onClick: () => doAction(inst.id, "stop"), disabled: inst.status === "stopped" || inst.status === "deploying" }, "\u505C\u6B62"), /* @__PURE__ */ import_react11.default.createElement(Button_default, { size: "compact", variant: "default", icon: /* @__PURE__ */ import_react11.default.createElement(RotateCw, { size: 14 }), onClick: () => doAction(inst.id, "restart") }, "\u91CD\u542F"), /* @__PURE__ */ import_react11.default.createElement(Button_default, { size: "compact", variant: "default", icon: /* @__PURE__ */ import_react11.default.createElement(Terminal, { size: 14 }), onClick: () => openLogs(inst) }, "\u65E5\u5FD7")), /* @__PURE__ */ import_react11.default.createElement(Button_default, { size: "compact", variant: "default", icon: /* @__PURE__ */ import_react11.default.createElement(RefreshCw, { size: 14 }), onClick: () => doAction(inst.id, "status") }, "\u72B6\u6001"), /* @__PURE__ */ import_react11.default.createElement(Button_default, { size: "compact", variant: "danger", icon: /* @__PURE__ */ import_react11.default.createElement(Trash2, { size: 14 }), onClick: () => setDeleteTarget(inst) }, "\u5220\u9664")));
    })), /* @__PURE__ */ import_react11.default.createElement(
      Modal_default,
      {
        open: deployOpen,
        title: "\u90E8\u7F72\u4E2D\u95F4\u4EF6",
        width: 560,
        onClose: () => setDeployOpen(false),
        footer: /* @__PURE__ */ import_react11.default.createElement(import_react11.default.Fragment, null, /* @__PURE__ */ import_react11.default.createElement(Button_default, { variant: "default", onClick: () => setDeployOpen(false) }, "\u53D6\u6D88"), /* @__PURE__ */ import_react11.default.createElement(Button_default, { variant: "primary", icon: /* @__PURE__ */ import_react11.default.createElement(Server, { size: 16 }), onClick: handleDeploy, disabled: !resourceReady }, "\u5F00\u59CB\u90E8\u7F72"))
      },
      formError && /* @__PURE__ */ import_react11.default.createElement("div", { style: { color: "var(--sp-error)", background: "var(--sp-error-light)", border: "1px solid var(--sp-error)", borderRadius: "var(--sp-radius-md)", padding: "8px 12px", marginBottom: "var(--sp-space-md)", fontSize: "var(--sp-fs-sm)" } }, formError),
      /* @__PURE__ */ import_react11.default.createElement("div", { style: { fontSize: "var(--sp-fs-xs)", color: "var(--sp-text-muted)", marginBottom: "var(--sp-space-md)" } }, "\u76EE\u6807\u673A systemd\uFF1A", systemdStatus === "available" ? "\u53EF\u7528\uFF08\u90E8\u7F72\u540E\u53EF\u9009\u6CE8\u518C\u4E3A\u7CFB\u7EDF\u670D\u52A1\uFF09" : systemdStatus === "unavailable" ? "\u4E0D\u53EF\u7528\uFF08\u90E8\u7F72\u4E0D\u53D7\u5F71\u54CD\uFF0C\u5C06\u56DE\u9000\u4E3A nohup \u540E\u53F0\u8FD0\u884C\uFF09" : "\u672A\u77E5\uFF08\u90E8\u7F72\u4E0D\u53D7\u5F71\u54CD\uFF0C\u811A\u672C\u6210\u529F\u5373\u89C6\u4E3A\u5DF2\u90E8\u7F72\uFF09"),
      /* @__PURE__ */ import_react11.default.createElement("div", { className: "sp-form-group" }, /* @__PURE__ */ import_react11.default.createElement("label", { className: "sp-form-label" }, "\u7C7B\u578B"), /* @__PURE__ */ import_react11.default.createElement("select", { className: "sp-input", value: form.type, onChange: (e) => handleTypeChange(e.target.value) }, MIDDLEWARE_TYPES.map((t) => /* @__PURE__ */ import_react11.default.createElement("option", { key: t.type, value: t.type }, t.label)))),
      /* @__PURE__ */ import_react11.default.createElement(Input_default, { label: "\u5B9E\u4F8B\u540D\u79F0", value: form.name, onChange: (e) => setForm({ ...form, name: e.target.value }), placeholder: "\u5982 my-redis" }),
      /* @__PURE__ */ import_react11.default.createElement("div", { className: "sp-form-group" }, /* @__PURE__ */ import_react11.default.createElement("label", { className: "sp-form-label" }, "\u90E8\u7F72\u76EE\u6807"), /* @__PURE__ */ import_react11.default.createElement("div", { style: { display: "flex", gap: "0.5rem", marginBottom: "0.75rem" } }, /* @__PURE__ */ import_react11.default.createElement(
        "button",
        {
          type: "button",
          className: `btn ${form.targetMode === "local" ? "btn-primary" : "btn-outline"}`,
          onClick: () => setForm((f) => ({ ...f, targetMode: "local" })),
          style: { display: "inline-flex", alignItems: "center", gap: 6 }
        },
        /* @__PURE__ */ import_react11.default.createElement(Server, { size: 16 }),
        " \u672C\u673A"
      ), /* @__PURE__ */ import_react11.default.createElement(
        "button",
        {
          type: "button",
          className: `btn ${form.targetMode === "server" ? "btn-primary" : "btn-outline"}`,
          onClick: () => setForm((f) => ({ ...f, targetMode: "server" })),
          style: { display: "inline-flex", alignItems: "center", gap: 6 }
        },
        /* @__PURE__ */ import_react11.default.createElement(Server, { size: 16 }),
        " \u5DF2\u767B\u8BB0\u670D\u52A1\u5668"
      ), /* @__PURE__ */ import_react11.default.createElement(
        "button",
        {
          type: "button",
          className: `btn ${form.targetMode === "manual" ? "btn-primary" : "btn-outline"}`,
          onClick: () => setForm((f) => ({ ...f, targetMode: "manual" })),
          style: { display: "inline-flex", alignItems: "center", gap: 6 }
        },
        /* @__PURE__ */ import_react11.default.createElement(Plus, { size: 16 }),
        " \u624B\u52A8\u4E3B\u673A"
      )), form.targetMode === "local" && /* @__PURE__ */ import_react11.default.createElement("p", { style: { fontSize: "var(--sp-fs-sm)", color: "var(--sp-text-muted)" } }, "\u90E8\u7F72\u5230\u9762\u677F\u6240\u5728\u670D\u52A1\u5668\uFF08\u672C\u673A\uFF09\u3002\u90E8\u7F72\u4EE5\u6267\u884C\u811A\u672C\u4E3A\u51C6\uFF1B\u672C\u673A\u4E3A Linux \u65F6\u53EF\u9009\u62E9\u6CE8\u518C\u4E3A systemctl \u670D\u52A1\uFF0C\u975E systemd \u73AF\u5883\u4F1A\u81EA\u52A8\u56DE\u9000\u5230 nohup \u540E\u53F0\u8FD0\u884C\uFF0C\u4E0D\u5F71\u54CD\u6838\u5FC3\u90E8\u7F72\u7ED3\u679C\u3002"), form.targetMode === "server" && /* @__PURE__ */ import_react11.default.createElement("div", { className: "form-group" }, /* @__PURE__ */ import_react11.default.createElement(
        "select",
        {
          className: "sp-input",
          value: form.serverId,
          onChange: (e) => setForm((f) => ({ ...f, serverId: e.target.value }))
        },
        /* @__PURE__ */ import_react11.default.createElement("option", { value: "" }, "\u2014 \u8BF7\u9009\u62E9 \u2014"),
        servers.map((s) => /* @__PURE__ */ import_react11.default.createElement("option", { key: s.id, value: s.id }, s.name, " (", s.host, ")"))
      ), servers.length === 0 && /* @__PURE__ */ import_react11.default.createElement("p", { style: { fontSize: "var(--sp-fs-xs)", color: "var(--sp-error)", marginTop: "0.4rem" } }, "\u6682\u65E0\u5DF2\u767B\u8BB0\u670D\u52A1\u5668\uFF0C\u8BF7\u5148\u5230\u300C\u670D\u52A1\u5668\u7BA1\u7406\u300D\u6DFB\u52A0\uFF0C\u6216\u9009\u62E9\u300C\u624B\u52A8\u4E3B\u673A\u300D\u3002")), form.targetMode === "manual" && /* @__PURE__ */ import_react11.default.createElement(import_react11.default.Fragment, null, form.targets.map((t, idx) => /* @__PURE__ */ import_react11.default.createElement("div", { key: idx, style: { border: "1px solid var(--sp-border-base)", borderRadius: "var(--sp-radius-md)", padding: "0.75rem", marginBottom: "0.75rem", background: "var(--sp-page-bg)" } }, /* @__PURE__ */ import_react11.default.createElement("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.5rem" } }, /* @__PURE__ */ import_react11.default.createElement("span", { style: { fontWeight: 600, fontSize: "var(--sp-fs-sm)", color: "var(--sp-text-primary)" } }, "\u4E3B\u673A ", idx + 1), form.targets.length > 1 && /* @__PURE__ */ import_react11.default.createElement("button", { type: "button", className: "btn btn-outline", style: { padding: "0.2rem 0.5rem", fontSize: "0.75rem", color: "var(--sp-error)", borderColor: "var(--sp-error-light)" }, onClick: () => removeTarget(idx) }, "\u5220\u9664")), /* @__PURE__ */ import_react11.default.createElement("div", { style: { display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.5rem" } }, /* @__PURE__ */ import_react11.default.createElement(Input_default, { label: "IP / \u57DF\u540D", value: t.host, onChange: (e) => updateTarget(idx, "host", e.target.value), placeholder: "192.168.1.10" }), /* @__PURE__ */ import_react11.default.createElement(Input_default, { label: "SSH \u7AEF\u53E3", type: "number", value: t.ssh_port, onChange: (e) => updateTarget(idx, "ssh_port", e.target.value) }), /* @__PURE__ */ import_react11.default.createElement(Input_default, { label: "\u8D26\u53F7", value: t.username, onChange: (e) => updateTarget(idx, "username", e.target.value), placeholder: "root" }), /* @__PURE__ */ import_react11.default.createElement(Input_default, { label: "\u5BC6\u7801", type: "password", value: t.password, onChange: (e) => updateTarget(idx, "password", e.target.value) })), /* @__PURE__ */ import_react11.default.createElement(Input_default, { label: "\u90E8\u7F72\u8DEF\u5F84\uFF08\u53EF\u9009\uFF0C\u9ED8\u8BA4 /opt/service-panel/middleware/<type>-<name>/data\uFF09", value: t.deploy_path, onChange: (e) => updateTarget(idx, "deploy_path", e.target.value), placeholder: "/opt/...", wrapperStyle: { marginTop: "0.5rem" } }))), /* @__PURE__ */ import_react11.default.createElement("button", { type: "button", className: "btn btn-outline", style: { display: "inline-flex", alignItems: "center", gap: 4 }, onClick: addTarget }, /* @__PURE__ */ import_react11.default.createElement(Plus, { size: 16 }), " \u6DFB\u52A0\u76EE\u6807\u4E3B\u673A"))),
      /* @__PURE__ */ import_react11.default.createElement("div", { style: { display: "flex", gap: "var(--sp-space-md)" } }, /* @__PURE__ */ import_react11.default.createElement(Input_default, { label: "\u7248\u672C", value: form.version, onChange: (e) => {
        setForm({ ...form, version: e.target.value });
        setResourceReady(false);
      }, wrapperStyle: { flex: 1 } }), !runtime && /* @__PURE__ */ import_react11.default.createElement(Input_default, { label: "\u7AEF\u53E3", type: "number", value: form.port, onChange: (e) => setForm({ ...form, port: e.target.value }), wrapperStyle: { flex: 1 } }), form.type === "minio" && /* @__PURE__ */ import_react11.default.createElement(Input_default, { label: "\u63A7\u5236\u53F0\u7AEF\u53E3", type: "number", value: form.console_port, onChange: (e) => setForm({ ...form, console_port: e.target.value }), wrapperStyle: { flex: 1 } })),
      /* @__PURE__ */ import_react11.default.createElement(Input_default, { label: "\u6570\u636E\u76EE\u5F55\uFF08\u53EF\u9009\uFF0C\u9ED8\u8BA4 /opt/service-panel/middleware/<type>-<name>/data\uFF09", value: form.data_dir, onChange: (e) => setForm({ ...form, data_dir: e.target.value }), placeholder: dataDirDefault(form.type, form.name || "<name>") }),
      /* @__PURE__ */ import_react11.default.createElement("div", { className: "sp-form-group", style: { marginTop: "var(--sp-space-md)" } }, /* @__PURE__ */ import_react11.default.createElement("div", { style: { fontWeight: 600, fontSize: "var(--sp-fs-sm)", color: "var(--sp-text-primary)", marginBottom: "var(--sp-space-sm)" } }, "\u9AD8\u7EA7\u5B89\u88C5\u8DEF\u5F84\uFF08\u53EF\u9009\uFF09"), /* @__PURE__ */ import_react11.default.createElement("div", { style: { display: "grid", gap: "var(--sp-space-sm)", padding: "var(--sp-space-md)", border: "1px solid var(--sp-border-base)", borderRadius: "var(--sp-radius-md)", background: "var(--sp-page-bg)" } }, /* @__PURE__ */ import_react11.default.createElement(
        Input_default,
        {
          label: "\u5B89\u88C5\u5305\u8DEF\u5F84\uFF08\u76EE\u6807\u673A\u5DF2\u5B58\u5728\u7684\u5B89\u88C5\u5305\uFF1B\u7559\u7A7A\u5219\u4F7F\u7528\u672C\u5E73\u53F0\u5DF2\u4E0A\u4F20\u5B89\u88C5\u5305\uFF09",
          value: form.package_path,
          onChange: (e) => setForm({ ...form, package_path: e.target.value }),
          placeholder: "/opt/packages/nginx-1.22.0.tar.gz"
        }
      ), /* @__PURE__ */ import_react11.default.createElement(
        Input_default,
        {
          label: "\u4F9D\u8D56\u5305\u8DEF\u5F84\uFF08\u5982 python \u7684 rpm \u4F9D\u8D56\u76EE\u5F55\uFF1B\u53EF\u9009\uFF09",
          value: form.dependency_package_path,
          onChange: (e) => setForm({ ...form, dependency_package_path: e.target.value }),
          placeholder: "/opt/deps/rpms"
        }
      ), /* @__PURE__ */ import_react11.default.createElement(
        Input_default,
        {
          label: "\u8F6F\u4EF6\u8DEF\u5F84\uFF08\u5B89\u88C5\u524D\u7F00\uFF1B\u7559\u7A7A\u9ED8\u8BA4\u6309 <type>-<name> \u9694\u79BB\uFF09",
          value: form.software_path,
          onChange: (e) => setForm({ ...form, software_path: e.target.value }),
          placeholder: softwarePathDefault(form.type, form.name || "<name>")
        }
      ), /* @__PURE__ */ import_react11.default.createElement("div", { style: { display: "flex", flexWrap: "wrap", gap: "var(--sp-space-lg)", marginTop: "var(--sp-space-xs)" } }, /* @__PURE__ */ import_react11.default.createElement("label", { style: { display: "inline-flex", alignItems: "center", gap: 6, fontSize: "var(--sp-fs-sm)", color: "var(--sp-text-secondary)", cursor: "pointer" } }, /* @__PURE__ */ import_react11.default.createElement("input", { type: "checkbox", checked: form.systemd_enabled, onChange: (e) => setForm({ ...form, systemd_enabled: e.target.checked }) }), "\u5F00\u673A\u81EA\u542F\uFF08systemctl enable\uFF09"), /* @__PURE__ */ import_react11.default.createElement("label", { style: { display: "inline-flex", alignItems: "center", gap: 6, fontSize: "var(--sp-fs-sm)", color: "var(--sp-text-secondary)", cursor: "pointer" } }, /* @__PURE__ */ import_react11.default.createElement("input", { type: "checkbox", checked: form.auto_start, onChange: (e) => setForm({ ...form, auto_start: e.target.checked }) }), "\u90E8\u7F72\u540E\u81EA\u52A8\u542F\u52A8")))),
      form.type === "redis" && /* @__PURE__ */ import_react11.default.createElement(Input_default, { label: "Redis \u5BC6\u7801\uFF08\u9ED8\u8BA4 123456\uFF09", value: form.redis_password, onChange: (e) => setForm({ ...form, redis_password: e.target.value }) }),
      form.type === "mongo" && /* @__PURE__ */ import_react11.default.createElement("div", { style: { display: "flex", gap: "var(--sp-space-md)" } }, /* @__PURE__ */ import_react11.default.createElement(Input_default, { label: "Mongo \u7528\u6237\u540D\uFF08\u53EF\u9009\uFF0C\u7559\u7A7A\u4E0D\u5F00\u542F\u9274\u6743\uFF09", value: form.mongo_username, onChange: (e) => setForm({ ...form, mongo_username: e.target.value }), wrapperStyle: { flex: 1 } }), /* @__PURE__ */ import_react11.default.createElement(Input_default, { label: "Mongo \u5BC6\u7801", type: "password", value: form.mongo_password, onChange: (e) => setForm({ ...form, mongo_password: e.target.value }), wrapperStyle: { flex: 1 } })),
      form.type === "minio" && /* @__PURE__ */ import_react11.default.createElement("div", { style: { display: "flex", gap: "var(--sp-space-md)" } }, /* @__PURE__ */ import_react11.default.createElement(Input_default, { label: "MinIO \u8D26\u53F7\uFF08\u9ED8\u8BA4 minioadmin\uFF09", value: form.minio_user, onChange: (e) => setForm({ ...form, minio_user: e.target.value }), wrapperStyle: { flex: 1 } }), /* @__PURE__ */ import_react11.default.createElement(Input_default, { label: "MinIO \u5BC6\u7801", type: "password", value: form.minio_password, onChange: (e) => setForm({ ...form, minio_password: e.target.value }), wrapperStyle: { flex: 1 } })),
      form.type === "tomcat" && /* @__PURE__ */ import_react11.default.createElement(Input_default, { label: "JDK HOME\uFF08\u53EF\u9009\uFF1B\u7559\u7A7A\u5219\u81EA\u52A8\u4F7F\u7528\u540C\u4E3B\u673A\u5DF2\u90E8\u7F72\u7684 jdk \u5B9E\u4F8B\uFF09", value: form.jdk_home, onChange: (e) => setForm({ ...form, jdk_home: e.target.value }), placeholder: "/opt/service-panel/middleware/jdk-xxx/home" }),
      /* @__PURE__ */ import_react11.default.createElement("div", { style: { marginTop: "var(--sp-space-md)" } }, /* @__PURE__ */ import_react11.default.createElement(
        ResourceUploader,
        {
          type: form.type,
          version: form.version,
          onUploaded: () => {
            setResourceReady(true);
            setFormError("");
          },
          onVersionParsed: (v) => {
            setForm((f) => ({ ...f, version: v }));
            setResourceReady(false);
          }
        }
      ), /* @__PURE__ */ import_react11.default.createElement("div", { style: { display: "flex", alignItems: "center", gap: 6, marginTop: 8, fontSize: "var(--sp-fs-xs)" } }, checkingResource ? /* @__PURE__ */ import_react11.default.createElement("span", { style: { color: "var(--sp-text-muted)" } }, "\u6B63\u5728\u68C0\u67E5\u5B89\u88C5\u5305\u2026") : resourceReady ? /* @__PURE__ */ import_react11.default.createElement("span", { style: { display: "inline-flex", alignItems: "center", gap: 4, color: "var(--sp-success)" } }, /* @__PURE__ */ import_react11.default.createElement(CloudUpload, { size: 14 }), " \u5B89\u88C5\u5305\u5DF2\u4E0A\u4F20\uFF0C\u53EF\u90E8\u7F72") : /* @__PURE__ */ import_react11.default.createElement("span", { style: { display: "inline-flex", alignItems: "center", gap: 4, color: "var(--sp-warning)" } }, /* @__PURE__ */ import_react11.default.createElement(CircleAlert, { size: 14 }), " \u8BF7\u5148\u4E0A\u4F20 ", form.type, " ", form.version, " \u7684\u5B89\u88C5\u5305\u540E\u518D\u90E8\u7F72")))
    ), /* @__PURE__ */ import_react11.default.createElement(
      Modal_default,
      {
        open: logsOpen,
        title: logTitle,
        width: 720,
        onClose: () => setLogsOpen(false),
        footer: /* @__PURE__ */ import_react11.default.createElement(Button_default, { variant: "default", onClick: () => setLogsOpen(false) }, "\u5173\u95ED")
      },
      /* @__PURE__ */ import_react11.default.createElement(
        "pre",
        {
          className: "sp-log-pre",
          style: {
            fontFamily: 'var(--sp-font-code), "JetBrains Mono", "Fira Code", "Cascadia Code", Consolas, monospace',
            whiteSpace: "pre-wrap",
            wordBreak: "break-word",
            overflowWrap: "anywhere",
            margin: 0
          }
        },
        currentLogs
      )
    ), /* @__PURE__ */ import_react11.default.createElement(
      ConfirmDialog_default,
      {
        open: !!deleteTarget,
        danger: true,
        title: "\u786E\u8BA4\u5220\u9664\u4E2D\u95F4\u4EF6\u5B9E\u4F8B\uFF1F",
        message: deleteTarget ? `\u5C06\u505C\u6B62\u5E76\u79FB\u9664\u670D\u52A1\uFF08\u542B\u6570\u636E\u76EE\u5F55\uFF09\uFF0C\u5B9E\u4F8B\u300C${deleteTarget.name}\u300D\u5C06\u88AB\u6C38\u4E45\u5220\u9664\uFF0C\u6B64\u64CD\u4F5C\u4E0D\u53EF\u6062\u590D\u3002` : "",
        confirmText: "\u5220\u9664",
        cancelText: "\u53D6\u6D88",
        onConfirm: confirmDelete,
        onCancel: () => setDeleteTarget(null)
      }
    ));
  }
})();
/*! Bundled license information:

lucide-react/dist/esm/shared/src/utils/mergeClasses.mjs:
  (**
   * @license lucide-react v1.24.0 - ISC
   *
   * This source code is licensed under the ISC license.
   * See the LICENSE file in the root directory of this source tree.
   *)

lucide-react/dist/esm/shared/src/utils/toKebabCase.mjs:
  (**
   * @license lucide-react v1.24.0 - ISC
   *
   * This source code is licensed under the ISC license.
   * See the LICENSE file in the root directory of this source tree.
   *)

lucide-react/dist/esm/shared/src/utils/toCamelCase.mjs:
  (**
   * @license lucide-react v1.24.0 - ISC
   *
   * This source code is licensed under the ISC license.
   * See the LICENSE file in the root directory of this source tree.
   *)

lucide-react/dist/esm/shared/src/utils/toPascalCase.mjs:
  (**
   * @license lucide-react v1.24.0 - ISC
   *
   * This source code is licensed under the ISC license.
   * See the LICENSE file in the root directory of this source tree.
   *)

lucide-react/dist/esm/defaultAttributes.mjs:
  (**
   * @license lucide-react v1.24.0 - ISC
   *
   * This source code is licensed under the ISC license.
   * See the LICENSE file in the root directory of this source tree.
   *)

lucide-react/dist/esm/shared/src/utils/hasA11yProp.mjs:
  (**
   * @license lucide-react v1.24.0 - ISC
   *
   * This source code is licensed under the ISC license.
   * See the LICENSE file in the root directory of this source tree.
   *)

lucide-react/dist/esm/context.mjs:
  (**
   * @license lucide-react v1.24.0 - ISC
   *
   * This source code is licensed under the ISC license.
   * See the LICENSE file in the root directory of this source tree.
   *)

lucide-react/dist/esm/Icon.mjs:
  (**
   * @license lucide-react v1.24.0 - ISC
   *
   * This source code is licensed under the ISC license.
   * See the LICENSE file in the root directory of this source tree.
   *)

lucide-react/dist/esm/createLucideIcon.mjs:
  (**
   * @license lucide-react v1.24.0 - ISC
   *
   * This source code is licensed under the ISC license.
   * See the LICENSE file in the root directory of this source tree.
   *)

lucide-react/dist/esm/icons/boxes.mjs:
  (**
   * @license lucide-react v1.24.0 - ISC
   *
   * This source code is licensed under the ISC license.
   * See the LICENSE file in the root directory of this source tree.
   *)

lucide-react/dist/esm/icons/circle-alert.mjs:
  (**
   * @license lucide-react v1.24.0 - ISC
   *
   * This source code is licensed under the ISC license.
   * See the LICENSE file in the root directory of this source tree.
   *)

lucide-react/dist/esm/icons/circle-check.mjs:
  (**
   * @license lucide-react v1.24.0 - ISC
   *
   * This source code is licensed under the ISC license.
   * See the LICENSE file in the root directory of this source tree.
   *)

lucide-react/dist/esm/icons/cloud-upload.mjs:
  (**
   * @license lucide-react v1.24.0 - ISC
   *
   * This source code is licensed under the ISC license.
   * See the LICENSE file in the root directory of this source tree.
   *)

lucide-react/dist/esm/icons/info.mjs:
  (**
   * @license lucide-react v1.24.0 - ISC
   *
   * This source code is licensed under the ISC license.
   * See the LICENSE file in the root directory of this source tree.
   *)

lucide-react/dist/esm/icons/loader-circle.mjs:
  (**
   * @license lucide-react v1.24.0 - ISC
   *
   * This source code is licensed under the ISC license.
   * See the LICENSE file in the root directory of this source tree.
   *)

lucide-react/dist/esm/icons/play.mjs:
  (**
   * @license lucide-react v1.24.0 - ISC
   *
   * This source code is licensed under the ISC license.
   * See the LICENSE file in the root directory of this source tree.
   *)

lucide-react/dist/esm/icons/plus.mjs:
  (**
   * @license lucide-react v1.24.0 - ISC
   *
   * This source code is licensed under the ISC license.
   * See the LICENSE file in the root directory of this source tree.
   *)

lucide-react/dist/esm/icons/refresh-cw.mjs:
  (**
   * @license lucide-react v1.24.0 - ISC
   *
   * This source code is licensed under the ISC license.
   * See the LICENSE file in the root directory of this source tree.
   *)

lucide-react/dist/esm/icons/rotate-cw.mjs:
  (**
   * @license lucide-react v1.24.0 - ISC
   *
   * This source code is licensed under the ISC license.
   * See the LICENSE file in the root directory of this source tree.
   *)

lucide-react/dist/esm/icons/server.mjs:
  (**
   * @license lucide-react v1.24.0 - ISC
   *
   * This source code is licensed under the ISC license.
   * See the LICENSE file in the root directory of this source tree.
   *)

lucide-react/dist/esm/icons/square.mjs:
  (**
   * @license lucide-react v1.24.0 - ISC
   *
   * This source code is licensed under the ISC license.
   * See the LICENSE file in the root directory of this source tree.
   *)

lucide-react/dist/esm/icons/terminal.mjs:
  (**
   * @license lucide-react v1.24.0 - ISC
   *
   * This source code is licensed under the ISC license.
   * See the LICENSE file in the root directory of this source tree.
   *)

lucide-react/dist/esm/icons/trash-2.mjs:
  (**
   * @license lucide-react v1.24.0 - ISC
   *
   * This source code is licensed under the ISC license.
   * See the LICENSE file in the root directory of this source tree.
   *)

lucide-react/dist/esm/icons/triangle-alert.mjs:
  (**
   * @license lucide-react v1.24.0 - ISC
   *
   * This source code is licensed under the ISC license.
   * See the LICENSE file in the root directory of this source tree.
   *)

lucide-react/dist/esm/icons/upload.mjs:
  (**
   * @license lucide-react v1.24.0 - ISC
   *
   * This source code is licensed under the ISC license.
   * See the LICENSE file in the root directory of this source tree.
   *)

lucide-react/dist/esm/icons/x.mjs:
  (**
   * @license lucide-react v1.24.0 - ISC
   *
   * This source code is licensed under the ISC license.
   * See the LICENSE file in the root directory of this source tree.
   *)

lucide-react/dist/esm/lucide-react.mjs:
  (**
   * @license lucide-react v1.24.0 - ISC
   *
   * This source code is licensed under the ISC license.
   * See the LICENSE file in the root directory of this source tree.
   *)
*/

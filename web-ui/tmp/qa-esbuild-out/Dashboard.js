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

  // src/utils/time.js
  function bjTime(dateStr) {
    if (!dateStr) return "";
    return new Date(dateStr).toLocaleString("zh-CN", {
      timeZone: "Asia/Shanghai",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false
    });
  }

  // src/pages/Dashboard.jsx
  var import_react7 = __toESM(__require("react"), 1);
  var import_axios2 = __toESM(__require("axios"), 1);

  // src/utils/ServerContext.jsx
  var import_react = __toESM(__require("react"), 1);
  var import_axios = __toESM(__require("axios"), 1);
  var ServerContext = (0, import_react.createContext)(null);
  function useServers() {
    const ctx = (0, import_react.useContext)(ServerContext);
    if (!ctx) return { servers: [], loading: false, fetchServers: async () => [], invalidate: () => {
    } };
    return ctx;
  }

  // node_modules/lucide-react/dist/esm/createLucideIcon.mjs
  var import_react4 = __require("react");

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
  var import_react3 = __require("react");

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
  var import_react2 = __require("react");
  var LucideContext = (0, import_react2.createContext)({});
  var useLucideContext = () => (0, import_react2.useContext)(LucideContext);

  // node_modules/lucide-react/dist/esm/Icon.mjs
  var Icon = (0, import_react3.forwardRef)(
    ({ color, size, strokeWidth, absoluteStrokeWidth, className = "", children, iconNode, ...rest }, ref) => {
      const {
        size: contextSize = 24,
        strokeWidth: contextStrokeWidth = 2,
        absoluteStrokeWidth: contextAbsoluteStrokeWidth = false,
        color: contextColor = "currentColor",
        className: contextClass = ""
      } = useLucideContext() ?? {};
      const calculatedStrokeWidth = absoluteStrokeWidth ?? contextAbsoluteStrokeWidth ? Number(strokeWidth ?? contextStrokeWidth) * 24 / Number(size ?? contextSize) : strokeWidth ?? contextStrokeWidth;
      return (0, import_react3.createElement)(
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
          ...iconNode.map(([tag, attrs]) => (0, import_react3.createElement)(tag, attrs)),
          ...Array.isArray(children) ? children : [children]
        ]
      );
    }
  );

  // node_modules/lucide-react/dist/esm/createLucideIcon.mjs
  var createLucideIcon = (iconName, iconNode) => {
    const Component = (0, import_react4.forwardRef)(
      ({ className, ...props }, ref) => (0, import_react4.createElement)(Icon, {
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

  // node_modules/lucide-react/dist/esm/icons/book-open.mjs
  var __iconNode = [
    ["path", { d: "M12 7v14", key: "1akyts" }],
    [
      "path",
      {
        d: "M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z",
        key: "ruj8y"
      }
    ]
  ];
  var BookOpen = createLucideIcon("book-open", __iconNode);

  // node_modules/lucide-react/dist/esm/icons/bot.mjs
  var __iconNode2 = [
    ["path", { d: "M12 8V4H8", key: "hb8ula" }],
    ["rect", { width: "16", height: "12", x: "4", y: "8", rx: "2", key: "enze0r" }],
    ["path", { d: "M2 14h2", key: "vft8re" }],
    ["path", { d: "M20 14h2", key: "4cs60a" }],
    ["path", { d: "M15 13v2", key: "1xurst" }],
    ["path", { d: "M9 13v2", key: "rq6x2g" }]
  ];
  var Bot = createLucideIcon("bot", __iconNode2);

  // node_modules/lucide-react/dist/esm/icons/box.mjs
  var __iconNode3 = [
    [
      "path",
      {
        d: "M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z",
        key: "hh9hay"
      }
    ],
    ["path", { d: "m3.3 7 8.7 5 8.7-5", key: "g66t2b" }],
    ["path", { d: "M12 22V12", key: "d0xqtd" }]
  ];
  var Box = createLucideIcon("box", __iconNode3);

  // node_modules/lucide-react/dist/esm/icons/chart-column.mjs
  var __iconNode4 = [
    ["path", { d: "M3 3v16a2 2 0 0 0 2 2h16", key: "c24i48" }],
    ["path", { d: "M18 17V9", key: "2bz60n" }],
    ["path", { d: "M13 17V5", key: "1frdt8" }],
    ["path", { d: "M8 17v-3", key: "17ska0" }]
  ];
  var ChartColumn = createLucideIcon("chart-column", __iconNode4);

  // node_modules/lucide-react/dist/esm/icons/chevron-down.mjs
  var __iconNode5 = [["path", { d: "m6 9 6 6 6-6", key: "qrunsl" }]];
  var ChevronDown = createLucideIcon("chevron-down", __iconNode5);

  // node_modules/lucide-react/dist/esm/icons/chevron-up.mjs
  var __iconNode6 = [["path", { d: "m18 15-6-6-6 6", key: "153udz" }]];
  var ChevronUp = createLucideIcon("chevron-up", __iconNode6);

  // node_modules/lucide-react/dist/esm/icons/circle-arrow-up.mjs
  var __iconNode7 = [
    ["circle", { cx: "12", cy: "12", r: "10", key: "1mglay" }],
    ["path", { d: "m16 12-4-4-4 4", key: "177agl" }],
    ["path", { d: "M12 16V8", key: "1sbj14" }]
  ];
  var CircleArrowUp = createLucideIcon("circle-arrow-up", __iconNode7);

  // node_modules/lucide-react/dist/esm/icons/circle-check.mjs
  var __iconNode8 = [
    ["circle", { cx: "12", cy: "12", r: "10", key: "1mglay" }],
    ["path", { d: "m9 12 2 2 4-4", key: "dzmm74" }]
  ];
  var CircleCheck = createLucideIcon("circle-check", __iconNode8);

  // node_modules/lucide-react/dist/esm/icons/circle-x.mjs
  var __iconNode9 = [
    ["circle", { cx: "12", cy: "12", r: "10", key: "1mglay" }],
    ["path", { d: "m15 9-6 6", key: "1uzhvr" }],
    ["path", { d: "m9 9 6 6", key: "z0biqf" }]
  ];
  var CircleX = createLucideIcon("circle-x", __iconNode9);

  // node_modules/lucide-react/dist/esm/icons/circle.mjs
  var __iconNode10 = [["circle", { cx: "12", cy: "12", r: "10", key: "1mglay" }]];
  var Circle = createLucideIcon("circle", __iconNode10);

  // node_modules/lucide-react/dist/esm/icons/cpu.mjs
  var __iconNode11 = [
    ["path", { d: "M12 20v2", key: "1lh1kg" }],
    ["path", { d: "M12 2v2", key: "tus03m" }],
    ["path", { d: "M17 20v2", key: "1rnc9c" }],
    ["path", { d: "M17 2v2", key: "11trls" }],
    ["path", { d: "M2 12h2", key: "1t8f8n" }],
    ["path", { d: "M2 17h2", key: "7oei6x" }],
    ["path", { d: "M2 7h2", key: "asdhe0" }],
    ["path", { d: "M20 12h2", key: "1q8mjw" }],
    ["path", { d: "M20 17h2", key: "1fpfkl" }],
    ["path", { d: "M20 7h2", key: "1o8tra" }],
    ["path", { d: "M7 20v2", key: "4gnj0m" }],
    ["path", { d: "M7 2v2", key: "1i4yhu" }],
    ["rect", { x: "4", y: "4", width: "16", height: "16", rx: "2", key: "1vbyd7" }],
    ["rect", { x: "8", y: "8", width: "8", height: "8", rx: "1", key: "z9xiuo" }]
  ];
  var Cpu = createLucideIcon("cpu", __iconNode11);

  // node_modules/lucide-react/dist/esm/icons/file-text.mjs
  var __iconNode12 = [
    [
      "path",
      {
        d: "M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z",
        key: "1oefj6"
      }
    ],
    ["path", { d: "M14 2v5a1 1 0 0 0 1 1h5", key: "wfsgrz" }],
    ["path", { d: "M10 9H8", key: "b1mrlr" }],
    ["path", { d: "M16 13H8", key: "t4e002" }],
    ["path", { d: "M16 17H8", key: "z1uh3a" }]
  ];
  var FileText = createLucideIcon("file-text", __iconNode12);

  // node_modules/lucide-react/dist/esm/icons/folder-open.mjs
  var __iconNode13 = [
    [
      "path",
      {
        d: "m6 14 1.5-2.9A2 2 0 0 1 9.24 10H20a2 2 0 0 1 1.94 2.5l-1.54 6a2 2 0 0 1-1.95 1.5H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H18a2 2 0 0 1 2 2v2",
        key: "usdka0"
      }
    ]
  ];
  var FolderOpen = createLucideIcon("folder-open", __iconNode13);

  // node_modules/lucide-react/dist/esm/icons/link-2.mjs
  var __iconNode14 = [
    ["path", { d: "M9 17H7A5 5 0 0 1 7 7h2", key: "8i5ue5" }],
    ["path", { d: "M15 7h2a5 5 0 1 1 0 10h-2", key: "1b9ql8" }],
    ["line", { x1: "8", x2: "16", y1: "12", y2: "12", key: "1jonct" }]
  ];
  var Link2 = createLucideIcon("link-2", __iconNode14);

  // node_modules/lucide-react/dist/esm/icons/message-square.mjs
  var __iconNode15 = [
    [
      "path",
      {
        d: "M22 17a2 2 0 0 1-2 2H6.828a2 2 0 0 0-1.414.586l-2.202 2.202A.71.71 0 0 1 2 21.286V5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2z",
        key: "18887p"
      }
    ]
  ];
  var MessageSquare = createLucideIcon("message-square", __iconNode15);

  // node_modules/lucide-react/dist/esm/icons/network.mjs
  var __iconNode16 = [
    ["rect", { x: "16", y: "16", width: "6", height: "6", rx: "1", key: "4q2zg0" }],
    ["rect", { x: "2", y: "16", width: "6", height: "6", rx: "1", key: "8cvhb9" }],
    ["rect", { x: "9", y: "2", width: "6", height: "6", rx: "1", key: "1egb70" }],
    ["path", { d: "M5 16v-3a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v3", key: "1jsf9p" }],
    ["path", { d: "M12 12V8", key: "2874zd" }]
  ];
  var Network = createLucideIcon("network", __iconNode16);

  // node_modules/lucide-react/dist/esm/icons/package.mjs
  var __iconNode17 = [
    [
      "path",
      {
        d: "M11 21.73a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73z",
        key: "1a0edw"
      }
    ],
    ["path", { d: "M12 22V12", key: "d0xqtd" }],
    ["polyline", { points: "3.29 7 12 12 20.71 7", key: "ousv84" }],
    ["path", { d: "m7.5 4.27 9 5.15", key: "1c824w" }]
  ];
  var Package = createLucideIcon("package", __iconNode17);

  // node_modules/lucide-react/dist/esm/icons/play.mjs
  var __iconNode18 = [
    [
      "path",
      {
        d: "M5 5a2 2 0 0 1 3.008-1.728l11.997 6.998a2 2 0 0 1 .003 3.458l-12 7A2 2 0 0 1 5 19z",
        key: "10ikf1"
      }
    ]
  ];
  var Play = createLucideIcon("play", __iconNode18);

  // node_modules/lucide-react/dist/esm/icons/power.mjs
  var __iconNode19 = [
    ["path", { d: "M12 2v10", key: "mnfbl" }],
    ["path", { d: "M18.4 6.6a9 9 0 1 1-12.77.04", key: "obofu9" }]
  ];
  var Power = createLucideIcon("power", __iconNode19);

  // node_modules/lucide-react/dist/esm/icons/refresh-cw.mjs
  var __iconNode20 = [
    ["path", { d: "M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8", key: "v9h5vc" }],
    ["path", { d: "M21 3v5h-5", key: "1q7to0" }],
    ["path", { d: "M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16", key: "3uifl3" }],
    ["path", { d: "M8 16H3v5", key: "1cv678" }]
  ];
  var RefreshCw = createLucideIcon("refresh-cw", __iconNode20);

  // node_modules/lucide-react/dist/esm/icons/rotate-cw.mjs
  var __iconNode21 = [
    ["path", { d: "M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8", key: "1p45f6" }],
    ["path", { d: "M21 3v5h-5", key: "1q7to0" }]
  ];
  var RotateCw = createLucideIcon("rotate-cw", __iconNode21);

  // node_modules/lucide-react/dist/esm/icons/search.mjs
  var __iconNode22 = [
    ["path", { d: "m21 21-4.34-4.34", key: "14j7rj" }],
    ["circle", { cx: "11", cy: "11", r: "8", key: "4ej97u" }]
  ];
  var Search = createLucideIcon("search", __iconNode22);

  // node_modules/lucide-react/dist/esm/icons/send.mjs
  var __iconNode23 = [
    [
      "path",
      {
        d: "M14.536 21.686a.5.5 0 0 0 .937-.024l6.5-19a.496.496 0 0 0-.635-.635l-19 6.5a.5.5 0 0 0-.024.937l7.93 3.18a2 2 0 0 1 1.112 1.11z",
        key: "1ffxy3"
      }
    ],
    ["path", { d: "m21.854 2.147-10.94 10.939", key: "12cjpa" }]
  ];
  var Send = createLucideIcon("send", __iconNode23);

  // node_modules/lucide-react/dist/esm/icons/server.mjs
  var __iconNode24 = [
    ["rect", { width: "20", height: "8", x: "2", y: "2", rx: "2", ry: "2", key: "ngkwjq" }],
    ["rect", { width: "20", height: "8", x: "2", y: "14", rx: "2", ry: "2", key: "iecqi9" }],
    ["line", { x1: "6", x2: "6.01", y1: "6", y2: "6", key: "16zg32" }],
    ["line", { x1: "6", x2: "6.01", y1: "18", y2: "18", key: "nzw8ys" }]
  ];
  var Server = createLucideIcon("server", __iconNode24);

  // node_modules/lucide-react/dist/esm/icons/square.mjs
  var __iconNode25 = [
    ["rect", { width: "18", height: "18", x: "3", y: "3", rx: "2", key: "afitv7" }]
  ];
  var Square = createLucideIcon("square", __iconNode25);

  // node_modules/lucide-react/dist/esm/icons/terminal.mjs
  var __iconNode26 = [
    ["path", { d: "M12 19h8", key: "baeox8" }],
    ["path", { d: "m4 17 6-6-6-6", key: "1yngyt" }]
  ];
  var Terminal = createLucideIcon("terminal", __iconNode26);

  // node_modules/lucide-react/dist/esm/icons/trash-2.mjs
  var __iconNode27 = [
    ["path", { d: "M10 11v6", key: "nco0om" }],
    ["path", { d: "M14 11v6", key: "outv1u" }],
    ["path", { d: "M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6", key: "miytrc" }],
    ["path", { d: "M3 6h18", key: "d0wm0j" }],
    ["path", { d: "M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2", key: "e791ji" }]
  ];
  var Trash2 = createLucideIcon("trash-2", __iconNode27);

  // node_modules/lucide-react/dist/esm/icons/wifi-off.mjs
  var __iconNode28 = [
    ["path", { d: "M12 20h.01", key: "zekei9" }],
    ["path", { d: "M8.5 16.429a5 5 0 0 1 7 0", key: "1bycff" }],
    ["path", { d: "M5 12.859a10 10 0 0 1 5.17-2.69", key: "1dl1wf" }],
    ["path", { d: "M19 12.859a10 10 0 0 0-2.007-1.523", key: "4k23kn" }],
    ["path", { d: "M2 8.82a15 15 0 0 1 4.177-2.643", key: "1grhjp" }],
    ["path", { d: "M22 8.82a15 15 0 0 0-11.288-3.764", key: "z3jwby" }],
    ["path", { d: "m2 2 20 20", key: "1ooewy" }]
  ];
  var WifiOff = createLucideIcon("wifi-off", __iconNode28);

  // node_modules/lucide-react/dist/esm/icons/wifi.mjs
  var __iconNode29 = [
    ["path", { d: "M12 20h.01", key: "zekei9" }],
    ["path", { d: "M2 8.82a15 15 0 0 1 20 0", key: "dnpr2z" }],
    ["path", { d: "M5 12.859a10 10 0 0 1 14 0", key: "1x1e6c" }],
    ["path", { d: "M8.5 16.429a5 5 0 0 1 7 0", key: "1bycff" }]
  ];
  var Wifi = createLucideIcon("wifi", __iconNode29);

  // node_modules/lucide-react/dist/esm/icons/x.mjs
  var __iconNode30 = [
    ["path", { d: "M18 6 6 18", key: "1bl5f8" }],
    ["path", { d: "m6 6 12 12", key: "d8bk6v" }]
  ];
  var X = createLucideIcon("x", __iconNode30);

  // src/pages/Dashboard.jsx
  var import_react_router_dom = __require("react-router-dom");

  // src/components/ui/StepBar.jsx
  var import_react5 = __toESM(__require("react"), 1);
  function StepBar({ steps = [], current = 0, onStepClick, className = "" }) {
    const items = steps.map((s) => typeof s === "string" ? { label: s } : s);
    return /* @__PURE__ */ import_react5.default.createElement(
      "div",
      {
        className: `sp-stepbar ${className}`,
        style: { display: "flex", alignItems: "center", width: "100%", gap: 0, marginBottom: "1.5rem" }
      },
      items.map((it, idx) => {
        const done = idx < current;
        const active = idx === current;
        const clickable = !!onStepClick && idx <= current;
        return /* @__PURE__ */ import_react5.default.createElement(import_react5.default.Fragment, { key: idx }, /* @__PURE__ */ import_react5.default.createElement(
          "button",
          {
            type: "button",
            disabled: !clickable,
            onClick: () => clickable && onStepClick(idx),
            style: {
              display: "flex",
              alignItems: "center",
              gap: "0.5rem",
              background: "transparent",
              border: "none",
              cursor: clickable ? "pointer" : "default",
              padding: 0,
              font: "inherit"
            }
          },
          /* @__PURE__ */ import_react5.default.createElement(
            "span",
            {
              style: {
                width: 28,
                height: 28,
                borderRadius: "50%",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: "0.85rem",
                fontWeight: 600,
                flexShrink: 0,
                background: done ? "var(--sp-primary)" : active ? "var(--sp-primary-light)" : "var(--sp-border-base)",
                color: done ? "var(--sp-text-on-dark)" : active ? "var(--sp-primary)" : "var(--sp-text-muted)",
                border: active ? "2px solid var(--sp-primary)" : "2px solid transparent",
                transition: "all 0.2s"
              }
            },
            it.icon ? it.icon : done ? "\u2713" : idx + 1
          ),
          /* @__PURE__ */ import_react5.default.createElement(
            "span",
            {
              style: {
                fontSize: "0.9rem",
                fontWeight: active ? 600 : 500,
                whiteSpace: "nowrap",
                color: done || active ? "var(--sp-text-primary)" : "var(--sp-text-muted)"
              }
            },
            it.label
          )
        ), idx < items.length - 1 && /* @__PURE__ */ import_react5.default.createElement(
          "div",
          {
            style: {
              flex: 1,
              height: 2,
              margin: "0 0.75rem",
              background: done ? "var(--sp-primary)" : "var(--sp-border-base)",
              borderRadius: 2,
              minWidth: 24
            }
          }
        ));
      })
    );
  }

  // src/components/ErrorBoundary.jsx
  var import_react6 = __toESM(__require("react"), 1);
  var ErrorBoundary = class extends import_react6.default.Component {
    constructor(props) {
      super(props);
      this.state = { hasError: false, error: null };
    }
    static getDerivedStateFromError(error) {
      return { hasError: true, error };
    }
    componentDidCatch(error, errorInfo) {
      console.error("[ErrorBoundary] \u5DF2\u6355\u83B7\u5B50\u7EC4\u4EF6\u6E32\u67D3\u5F02\u5E38\uFF1A", error, errorInfo);
    }
    handleReset = () => {
      this.setState({ hasError: false, error: null });
      if (typeof this.props.onReset === "function") {
        this.props.onReset();
      }
    };
    render() {
      if (this.state.hasError) {
        const { fallback } = this.props;
        if (fallback) {
          if (typeof fallback === "function") {
            const FallbackComp = fallback;
            return /* @__PURE__ */ import_react6.default.createElement(FallbackComp, { error: this.state.error, onReset: this.handleReset });
          }
          return fallback;
        }
        return /* @__PURE__ */ import_react6.default.createElement("div", { style: { padding: "2rem 1.5rem", textAlign: "center", color: "var(--sp-error)" } }, /* @__PURE__ */ import_react6.default.createElement("p", { style: { fontWeight: 600, marginBottom: "0.75rem", fontSize: "1rem" } }, "\u52A0\u8F7D\u51FA\u9519"), /* @__PURE__ */ import_react6.default.createElement("p", { style: { fontSize: "0.85rem", color: "var(--sp-text-muted)", marginBottom: "1.25rem", wordBreak: "break-word", whiteSpace: "pre-wrap" } }, this.state.error?.message || "\u53D1\u751F\u672A\u77E5\u9519\u8BEF"), /* @__PURE__ */ import_react6.default.createElement("div", { style: { display: "flex", gap: "0.75rem", justifyContent: "center" } }, /* @__PURE__ */ import_react6.default.createElement("button", { className: "btn btn-outline", onClick: this.handleReset }, "\u91CD\u8BD5")));
      }
      return this.props.children;
    }
  };

  // src/pages/Dashboard.jsx
  var API_URL = "/api";
  var SOURCE_LABEL = {
    panel: "\u9762\u677F\u90E8\u7F72",
    import_path: "\u76EE\u5F55\u63A5\u7BA1",
    import_systemd: "systemctl \u63A5\u7BA1",
    docker_import: "Docker \u5BB9\u5668"
  };
  function Dashboard() {
    const [services, setServices] = (0, import_react7.useState)([]);
    const [loading, setLoading] = (0, import_react7.useState)(true);
    const [fetchError, setFetchError] = (0, import_react7.useState)("");
    const [showImport, setShowImport] = (0, import_react7.useState)(false);
    const [uninstallService, setUninstallService] = (0, import_react7.useState)(null);
    const [currentPage, setCurrentPage] = (0, import_react7.useState)(1);
    const [pageSize, setPageSize] = (0, import_react7.useState)(10);
    const [platformIp, setPlatformIp] = (0, import_react7.useState)("");
    const { servers } = useServers();
    const serverMap = (0, import_react7.useMemo)(() => {
      const map = {};
      servers.forEach((s) => {
        map[s.id] = s.name;
      });
      return map;
    }, [servers]);
    const serverHostMap = (0, import_react7.useMemo)(() => {
      const map = {};
      servers.forEach((s) => {
        map[s.id] = s.host;
      });
      return map;
    }, [servers]);
    const fetchServices = async () => {
      setFetchError("");
      try {
        const res = await import_axios2.default.get(`${API_URL}/services`);
        setServices(Array.isArray(res.data) ? res.data : []);
      } catch (err) {
        const msg = err.response?.data?.detail || err.response?.data?.message || err.message || "\u670D\u52A1\u5217\u8868\u52A0\u8F7D\u5931\u8D25";
        console.error("\u52A0\u8F7D\u670D\u52A1\u5217\u8868\u5931\u8D25:", err);
        setFetchError(msg);
      } finally {
        setLoading(false);
      }
    };
    (0, import_react7.useEffect)(() => {
      import_axios2.default.get(`${API_URL}/system/settings`).then((res) => {
        const p = res.data.find((i) => i.key === "platform_ip");
        if (p && p.value) setPlatformIp(p.value);
      }).catch(() => {
      });
      fetchServices();
      const interval = setInterval(fetchServices, 15e3);
      return () => clearInterval(interval);
    }, []);
    const handleAction = async (id, action) => {
      try {
        if (action === "upgrade" && !window.confirm("\u786E\u5B9A\u8981\u6267\u884C\u5347\u7EA7\u5E76\u91CD\u542F\u670D\u52A1\u5417\uFF1F")) return;
        if (action === "delete") {
          await import_axios2.default.delete(`${API_URL}/services/${id}`, { params: { stop: false } });
        } else {
          await import_axios2.default.post(`${API_URL}/services/${id}/${action}`);
        }
        fetchServices();
      } catch (err) {
        alert(`\u64CD\u4F5C\u5931\u8D25: ${err.response?.data?.detail || err.message}`);
      }
    };
    const total = services.length;
    const running = services.filter((s) => s.status === "running").length;
    const stopped = services.filter((s) => s.status === "stopped").length;
    const error = services.filter((s) => s.status === "error").length;
    return /* @__PURE__ */ import_react7.default.createElement("div", { className: "animate-fade-in" }, /* @__PURE__ */ import_react7.default.createElement("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "1rem", flexWrap: "wrap" } }, /* @__PURE__ */ import_react7.default.createElement("div", null, /* @__PURE__ */ import_react7.default.createElement("h2", { style: { display: "flex", alignItems: "center", gap: "0.5rem" } }, /* @__PURE__ */ import_react7.default.createElement(ChartColumn, { size: 22, color: "var(--sp-primary)" }), " \u670D\u52A1\u770B\u677F"), /* @__PURE__ */ import_react7.default.createElement("p", { style: { marginBottom: "1.5rem" } }, "\u5B9E\u65F6\u76D1\u63A7\u7CFB\u7EDF\u670D\u52A1\u72B6\u6001\u4E0E\u8D44\u6E90\u5360\u7528\u3002\u53EF\u63A5\u7BA1 Linux \u4E0A\u5DF2\u90E8\u7F72\u7684\u9879\u76EE\u3002")), /* @__PURE__ */ import_react7.default.createElement(
      "button",
      {
        className: "btn btn-primary",
        style: { display: "inline-flex", alignItems: "center", gap: 8, padding: "0.65rem 1.25rem" },
        onClick: () => setShowImport(true)
      },
      /* @__PURE__ */ import_react7.default.createElement(Link2, { size: 18 }),
      " \u63A5\u7BA1\u5DF2\u6709\u670D\u52A1"
    )), /* @__PURE__ */ import_react7.default.createElement("div", { className: "card-grid" }, /* @__PURE__ */ import_react7.default.createElement("div", { className: "sp-card stat-card" }, /* @__PURE__ */ import_react7.default.createElement("span", { className: "stat-title" }, /* @__PURE__ */ import_react7.default.createElement(Package, { size: 15, style: { marginRight: "0.3rem", verticalAlign: "-2px" } }), "\u603B\u670D\u52A1\u6570"), /* @__PURE__ */ import_react7.default.createElement("span", { className: "stat-value" }, total)), /* @__PURE__ */ import_react7.default.createElement("div", { className: "sp-card stat-card", style: { borderLeft: "4px solid var(--sp-success)" } }, /* @__PURE__ */ import_react7.default.createElement("span", { className: "stat-title" }, /* @__PURE__ */ import_react7.default.createElement(Circle, { size: 12, color: "var(--sp-success)", fill: "var(--sp-success)", style: { marginRight: "0.3rem", verticalAlign: "-1px" } }), "\u8FD0\u884C\u4E2D"), /* @__PURE__ */ import_react7.default.createElement("span", { className: "stat-value", style: { color: "var(--sp-success)" } }, running)), /* @__PURE__ */ import_react7.default.createElement("div", { className: "sp-card stat-card", style: { borderLeft: "4px solid var(--sp-warning)" } }, /* @__PURE__ */ import_react7.default.createElement("span", { className: "stat-title" }, "\u26AA \u5DF2\u505C\u6B62"), /* @__PURE__ */ import_react7.default.createElement("span", { className: "stat-value", style: { color: "var(--sp-warning)" } }, stopped)), /* @__PURE__ */ import_react7.default.createElement("div", { className: "sp-card stat-card", style: { borderLeft: "4px solid var(--sp-error)" } }, /* @__PURE__ */ import_react7.default.createElement("span", { className: "stat-title" }, /* @__PURE__ */ import_react7.default.createElement(Circle, { size: 12, color: "var(--sp-error)", fill: "var(--sp-error)", style: { marginRight: "0.3rem", verticalAlign: "-1px" } }), "\u5F02\u5E38"), /* @__PURE__ */ import_react7.default.createElement("span", { className: "stat-value", style: { color: "var(--sp-error)" } }, error))), fetchError && /* @__PURE__ */ import_react7.default.createElement("div", { style: { display: "flex", alignItems: "center", gap: 8, color: "var(--sp-error)", background: "var(--sp-error-light)", border: "1px solid var(--sp-error)", borderRadius: "var(--sp-radius-md)", padding: "8px 12px", marginBottom: "var(--sp-space-md)", fontSize: "var(--sp-fs-sm)" } }, /* @__PURE__ */ import_react7.default.createElement(WifiOff, { size: 16 }), /* @__PURE__ */ import_react7.default.createElement("span", null, "\u670D\u52A1\u72B6\u6001\u52A0\u8F7D\u5931\u8D25\uFF1A", fetchError, "\uFF08\u5C06\u6BCF 15 \u79D2\u81EA\u52A8\u91CD\u8BD5\uFF09")), /* @__PURE__ */ import_react7.default.createElement("h3", { style: { marginTop: "2rem", marginBottom: "1rem" } }, "\u{1F4DD} \u670D\u52A1\u5217\u8868\u4E0E\u72B6\u6001\u6982\u89C8"), loading ? /* @__PURE__ */ import_react7.default.createElement("p", null, "\u52A0\u8F7D\u4E2D...") : services.length === 0 ? /* @__PURE__ */ import_react7.default.createElement("div", { className: "sp-card", style: { padding: "3rem", textAlign: "center" } }, /* @__PURE__ */ import_react7.default.createElement(Package, { size: 48, style: { margin: "0 auto 1rem", opacity: 0.5 } }), /* @__PURE__ */ import_react7.default.createElement("p", { style: { marginBottom: "1.5rem" } }, "\u6682\u65E0\u6CE8\u518C\u670D\u52A1\u3002\u53EF\u90E8\u7F72\u65B0\u9879\u76EE\uFF0C\u6216\u63A5\u7BA1\u670D\u52A1\u5668\u4E0A\u5DF2\u6709\u9879\u76EE\u3002"), /* @__PURE__ */ import_react7.default.createElement("div", { style: { display: "flex", gap: "1rem", justifyContent: "center", flexWrap: "wrap" } }, /* @__PURE__ */ import_react7.default.createElement("button", { className: "btn btn-primary", onClick: () => setShowImport(true) }, /* @__PURE__ */ import_react7.default.createElement(Link2, { size: 16 }), " \u63A5\u7BA1\u5DF2\u6709\u670D\u52A1"), /* @__PURE__ */ import_react7.default.createElement(import_react_router_dom.Link, { to: "/deploy", className: "btn btn-outline", style: { textDecoration: "none", padding: "0.75rem 1.5rem" } }, /* @__PURE__ */ import_react7.default.createElement(Package, { size: 15, style: { marginRight: "0.4rem", verticalAlign: "-2px" } }), "\u90E8\u7F72\u65B0\u670D\u52A1"))) : /* @__PURE__ */ import_react7.default.createElement("div", { style: { display: "flex", flexDirection: "column", gap: "1.5rem", marginBottom: "2rem" } }, (() => {
      const filtered = services;
      const totalItems = filtered.length;
      const totalPages = Math.ceil(totalItems / pageSize) || 1;
      const paginated = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);
      const groups = {};
      const LOCAL_KEY = "__local__";
      paginated.forEach((s) => {
        const h = (s.host || "").trim();
        const isLocal = !h || h === "127.0.0.1" || h === "localhost" || h === "::1";
        const key = isLocal ? LOCAL_KEY : h;
        if (!groups[key]) groups[key] = { isLocal, host: h, svcs: [] };
        groups[key].svcs.push(s);
      });
      return /* @__PURE__ */ import_react7.default.createElement(import_react7.default.Fragment, null, Object.entries(groups).map(([key, grp]) => /* @__PURE__ */ import_react7.default.createElement("div", { key }, /* @__PURE__ */ import_react7.default.createElement("div", { style: { display: "flex", alignItems: "center", gap: "0.5rem", marginBottom: "0.75rem" } }, /* @__PURE__ */ import_react7.default.createElement(Server, { size: 15, style: { color: grp.isLocal ? "var(--sp-primary)" : "var(--sp-success)" } }), /* @__PURE__ */ import_react7.default.createElement("span", { style: { fontSize: "0.9rem", fontWeight: 600, color: "var(--sp-text-primary)" } }, grp.isLocal ? "\u672C\u673A" : grp.host), !grp.isLocal && /* @__PURE__ */ import_react7.default.createElement("span", { style: { fontSize: "0.72rem", color: "var(--sp-text-muted)", fontFamily: "monospace" } }, grp.host), /* @__PURE__ */ import_react7.default.createElement("span", { style: { fontSize: "0.7rem", color: "var(--sp-text-muted)", background: "var(--sp-border-strong)", padding: "0.1rem 0.5rem", borderRadius: 4 } }, grp.svcs.length, " \u4E2A\u670D\u52A1")), /* @__PURE__ */ import_react7.default.createElement("div", { style: { display: "flex", flexDirection: "column", gap: "0.5rem" } }, grp.svcs.map((s) => /* @__PURE__ */ import_react7.default.createElement(ServiceCard, { key: s.id, service: s, serverMap, serverHostMap, platformIp, onAction: handleAction, onUninstall: () => setUninstallService(s) }))))), filtered.length === 0 && /* @__PURE__ */ import_react7.default.createElement("p", { style: { color: "var(--sp-text-muted)", textAlign: "center", padding: "2rem" } }, "\u65E0\u5339\u914D\u670D\u52A1"), totalItems > pageSize && /* @__PURE__ */ import_react7.default.createElement("div", { style: { display: "flex", justifyContent: "center", alignItems: "center", gap: "1rem", marginTop: "1rem", padding: "1rem 0" } }, /* @__PURE__ */ import_react7.default.createElement("button", { className: "btn btn-outline", disabled: currentPage === 1, onClick: () => setCurrentPage((p) => p - 1) }, "\u4E0A\u4E00\u9875"), /* @__PURE__ */ import_react7.default.createElement("span", { style: { fontSize: "0.9rem", color: "var(--sp-text-muted)" } }, currentPage, " / ", totalPages, " (\u5171 ", totalItems, " \u4E2A\u670D\u52A1)"), /* @__PURE__ */ import_react7.default.createElement("button", { className: "btn btn-outline", disabled: currentPage === totalPages, onClick: () => setCurrentPage((p) => p + 1) }, "\u4E0B\u4E00\u9875"), /* @__PURE__ */ import_react7.default.createElement(
        "select",
        {
          value: pageSize,
          onChange: (e) => {
            setPageSize(Number(e.target.value));
            setCurrentPage(1);
          },
          style: { background: "transparent", color: "var(--sp-text-muted)", border: "1px solid var(--sp-border-base)", borderRadius: 4, padding: "0.2rem 0.5rem" }
        },
        /* @__PURE__ */ import_react7.default.createElement("option", { value: 5 }, "5 \u6761/\u9875"),
        /* @__PURE__ */ import_react7.default.createElement("option", { value: 10 }, "10 \u6761/\u9875"),
        /* @__PURE__ */ import_react7.default.createElement("option", { value: 20 }, "20 \u6761/\u9875"),
        /* @__PURE__ */ import_react7.default.createElement("option", { value: 50 }, "50 \u6761/\u9875")
      )));
    })()), services.length > 0 && /* @__PURE__ */ import_react7.default.createElement("div", { style: { textAlign: "center", marginTop: "1rem", display: "flex", gap: "1rem", justifyContent: "center", flexWrap: "wrap" } }, /* @__PURE__ */ import_react7.default.createElement("button", { className: "btn btn-outline", onClick: () => setShowImport(true) }, /* @__PURE__ */ import_react7.default.createElement(Link2, { size: 16 }), " \u7EE7\u7EED\u63A5\u7BA1\u5176\u5B83\u670D\u52A1"), /* @__PURE__ */ import_react7.default.createElement(import_react_router_dom.Link, { to: "/deploy", className: "btn btn-outline", style: { textDecoration: "none" } }, /* @__PURE__ */ import_react7.default.createElement(Package, { size: 15, style: { marginRight: "0.4rem", verticalAlign: "-2px" } }), "\u90E8\u7F72\u65B0\u670D\u52A1\u6216\u5347\u7EA7")), showImport && /* @__PURE__ */ import_react7.default.createElement(
      ImportModal,
      {
        onClose: () => setShowImport(false),
        onImported: () => {
          setShowImport(false);
          fetchServices();
        },
        onRefreshed: fetchServices
      }
    ), uninstallService && /* @__PURE__ */ import_react7.default.createElement(
      AIUninstallModal,
      {
        service: uninstallService,
        onClose: () => setUninstallService(null),
        onSuccess: () => {
          setUninstallService(null);
          fetchServices();
        }
      }
    ));
  }
  function ServiceCard({ service, serverMap = {}, serverHostMap = {}, platformIp, onAction, onUninstall }) {
    const [statusData, setStatusData] = (0, import_react7.useState)({ cpu: 0, memory: 0 });
    const [expanded, setExpanded] = (0, import_react7.useState)(false);
    const [logsOpen, setLogsOpen] = (0, import_react7.useState)(false);
    (0, import_react7.useEffect)(() => {
      if (expanded && service.status === "running") {
        const fetchStatus = async () => {
          try {
            const res = await import_axios2.default.get(`${API_URL}/services/${service.id}/status`);
            setStatusData({ cpu: res.data.cpu || 0, memory: res.data.memory || 0, pid: res.data.pid });
          } catch (e) {
          }
        };
        fetchStatus();
        const interval = setInterval(fetchStatus, 3e3);
        return () => clearInterval(interval);
      }
    }, [expanded, service.status, service.id]);
    const statusMap = { running: "\u8FD0\u884C\u4E2D", stopped: "\u5DF2\u505C\u6B62", error: "\u5F02\u5E38" };
    const statusZh = statusMap[service.status] || service.status;
    const statusColor = service.status === "running" ? "var(--sp-success)" : service.status === "stopped" ? "var(--sp-warning)" : "var(--sp-error)";
    const sourceLabel = SOURCE_LABEL[service.source] || service.source || "panel";
    const unitName = service.systemd_unit || service.name;
    const handleDelete = () => {
      const msg = service.source && service.source !== "panel" ? `\u786E\u5B9A\u4ECE\u9762\u677F\u53D6\u6D88\u63A5\u7BA1\u300C${service.name}\u300D\u5417\uFF1F
\u9ED8\u8BA4\u4E0D\u4F1A\u505C\u6B62\u7EBF\u4E0A\u8FDB\u7A0B\uFF0C\u4EC5\u79FB\u9664\u7BA1\u7406\u8BB0\u5F55\u3002` : `\u786E\u5B9A\u5220\u9664\u670D\u52A1\u300C${service.name}\u300D\u5417\uFF1F
\u9ED8\u8BA4\u4E0D\u4F1A\u505C\u6B62\u8FDB\u7A0B\u3002`;
      if (window.confirm(msg)) {
        onAction(service.id, "delete");
      }
    };
    const handleAutostart = async () => {
      if (service.install_mode === "docker") {
        alert("Docker \u5BB9\u5668\u65E0\u9700\u914D\u7F6E systemctl \u5F00\u673A\u81EA\u542F");
        return;
      }
      if (!service.systemd_unit) {
        alert("\u8BE5\u670D\u52A1\u672A\u7ED1\u5B9A systemctl \u5355\u5143\uFF0C\u65E0\u6CD5\u914D\u7F6E\u5F00\u673A\u81EA\u542F");
        return;
      }
      try {
        const res = await import_axios2.default.post(`${API_URL}/services/${service.id}/autostart`);
        alert(res.data.message || "\u64CD\u4F5C\u5B8C\u6210");
      } catch (e) {
        alert(`\u914D\u7F6E\u5931\u8D25: ${e.response?.data?.detail || e.message}`);
      }
    };
    return /* @__PURE__ */ import_react7.default.createElement("div", { className: "accordion" }, /* @__PURE__ */ import_react7.default.createElement("div", { className: "accordion-header", onClick: () => setExpanded(!expanded) }, /* @__PURE__ */ import_react7.default.createElement("div", { style: { display: "flex", alignItems: "center", gap: "1rem", flexWrap: "wrap" } }, /* @__PURE__ */ import_react7.default.createElement("div", { style: { width: 12, height: 12, borderRadius: "50%", backgroundColor: statusColor } }), /* @__PURE__ */ import_react7.default.createElement("span", null, service.name, " ", /* @__PURE__ */ import_react7.default.createElement("span", { style: { color: "var(--sp-text-muted)", fontSize: "0.85rem" } }, "(", service.language, ")")), /* @__PURE__ */ import_react7.default.createElement("span", { className: "badge badge-default", style: { fontSize: "0.75rem" } }, service.current_version), /* @__PURE__ */ import_react7.default.createElement("span", { className: "badge badge-default", style: { fontSize: "0.7rem", opacity: 0.85 } }, sourceLabel), service.ports && service.ports.length > 0 && /* @__PURE__ */ import_react7.default.createElement("span", { style: { display: "inline-flex", alignItems: "center", gap: "0.3rem", fontSize: "0.7rem", color: "var(--sp-success)", background: "rgba(34,197,94,0.1)", padding: "0.15rem 0.5rem", borderRadius: 4 } }, /* @__PURE__ */ import_react7.default.createElement(Wifi, { size: 10 }), " ", service.ports.join(", "), service.status === "running" && service.ports.map((port) => {
      const targetHost = service.host || platformIp || window.location.hostname;
      return /* @__PURE__ */ import_react7.default.createElement(
        "button",
        {
          key: port,
          title: `\u6253\u5F00 http://${targetHost}:${port}`,
          onClick: (e) => {
            e.stopPropagation();
            window.open(`http://${targetHost}:${port}`, "_blank");
          },
          style: { background: "rgba(13, 148, 136,0.2)", border: "1px solid rgba(13, 148, 136,0.3)", borderRadius: 4, color: "var(--sp-primary)", cursor: "pointer", padding: "0 4px", fontSize: "0.65rem", lineHeight: "1.4" }
        },
        "\u2197",
        port
      );
    })), service.host && /* @__PURE__ */ import_react7.default.createElement("span", { className: "badge badge-primary", style: { fontSize: "0.65rem" } }, service.host)), /* @__PURE__ */ import_react7.default.createElement("div", { style: { display: "flex", alignItems: "center", gap: "0.75rem" } }, /* @__PURE__ */ import_react7.default.createElement("span", { className: `badge badge-${service.status === "running" ? "success" : service.status === "stopped" ? "warning" : "danger"}` }, statusZh), expanded ? /* @__PURE__ */ import_react7.default.createElement(ChevronUp, { size: 18 }) : /* @__PURE__ */ import_react7.default.createElement(ChevronDown, { size: 18 }))), expanded && /* @__PURE__ */ import_react7.default.createElement("div", { className: "accordion-body animate-fade-in" }, /* @__PURE__ */ import_react7.default.createElement("div", null, /* @__PURE__ */ import_react7.default.createElement("div", { style: { display: "flex", flexDirection: "column", gap: "0.75rem", marginBottom: "1.5rem" } }, /* @__PURE__ */ import_react7.default.createElement("p", null, /* @__PURE__ */ import_react7.default.createElement("strong", null, "\u90E8\u7F72\u8DEF\u5F84:"), " ", /* @__PURE__ */ import_react7.default.createElement("code", { style: { background: "var(--sp-primary-light)", color: "var(--sp-text-primary)", padding: "2px 6px", borderRadius: 4 } }, service.deploy_path)), /* @__PURE__ */ import_react7.default.createElement("p", null, /* @__PURE__ */ import_react7.default.createElement("strong", null, "\u542F\u52A8\u547D\u4EE4:"), " ", /* @__PURE__ */ import_react7.default.createElement("code", { style: { background: "var(--sp-primary-light)", color: "var(--sp-text-primary)", padding: "2px 6px", borderRadius: 4 } }, service.start_command)), service.install_mode !== "docker" && /* @__PURE__ */ import_react7.default.createElement("p", null, /* @__PURE__ */ import_react7.default.createElement("strong", null, "systemctl \u5355\u5143:"), " ", /* @__PURE__ */ import_react7.default.createElement("code", { style: { background: "var(--sp-primary-light)", color: "var(--sp-text-primary)", padding: "2px 6px", borderRadius: 4 } }, unitName, ".service")), /* @__PURE__ */ import_react7.default.createElement("p", null, /* @__PURE__ */ import_react7.default.createElement("strong", null, "\u90E8\u7F72\u6A21\u5F0F:"), " ", /* @__PURE__ */ import_react7.default.createElement("span", { className: `badge badge-${service.install_mode === "docker" ? "primary" : "default"}` }, service.install_mode === "docker" ? "Docker \u5BB9\u5668" : "\u6E90\u7801\u539F\u751F")), /* @__PURE__ */ import_react7.default.createElement("p", null, /* @__PURE__ */ import_react7.default.createElement("strong", null, "\u5F53\u524D\u7248\u672C:"), " ", service.current_version), service.ports && service.ports.length > 0 && /* @__PURE__ */ import_react7.default.createElement("p", null, /* @__PURE__ */ import_react7.default.createElement("strong", null, "\u8FD0\u884C\u7AEF\u53E3:"), " ", service.ports.map((port) => {
      const targetHost = service.host || platformIp || window.location.hostname;
      return /* @__PURE__ */ import_react7.default.createElement("span", { key: port, className: "badge badge-success", style: { display: "inline-flex", alignItems: "center", gap: "0.3rem", marginRight: "0.3rem" } }, port, service.status === "running" && /* @__PURE__ */ import_react7.default.createElement(
        "button",
        {
          title: `\u6253\u5F00 http://${targetHost}:${port}`,
          onClick: () => window.open(`http://${targetHost}:${port}`, "_blank"),
          style: { background: "rgba(13, 148, 136,0.25)", border: "1px solid rgba(13, 148, 136,0.4)", borderRadius: 3, color: "var(--sp-primary)", cursor: "pointer", padding: "0 4px", fontSize: "0.65rem", lineHeight: "1.4" }
        },
        "\u2197\u6253\u5F00"
      ));
    })), service.status === "running" && /* @__PURE__ */ import_react7.default.createElement("p", null, /* @__PURE__ */ import_react7.default.createElement("strong", null, "PID:"), " ", statusData.pid)), /* @__PURE__ */ import_react7.default.createElement("div", { style: { display: "flex", gap: "0.75rem", flexWrap: "wrap" } }, /* @__PURE__ */ import_react7.default.createElement("button", { onClick: () => onAction(service.id, "start"), className: "btn btn-outline", style: { color: "var(--sp-success)", borderColor: "rgba(16, 185, 129, 0.3)" } }, /* @__PURE__ */ import_react7.default.createElement(Play, { size: 16 }), " \u542F\u52A8"), /* @__PURE__ */ import_react7.default.createElement("button", { onClick: () => onAction(service.id, "stop"), className: "btn btn-outline", style: { color: "var(--sp-warning)", borderColor: "rgba(245, 158, 11, 0.3)" } }, /* @__PURE__ */ import_react7.default.createElement(Square, { size: 16 }), " \u505C\u6B62"), /* @__PURE__ */ import_react7.default.createElement("button", { onClick: () => onAction(service.id, "restart"), className: "btn btn-outline" }, /* @__PURE__ */ import_react7.default.createElement(RotateCw, { size: 16 }), " \u91CD\u542F"), /* @__PURE__ */ import_react7.default.createElement("button", { onClick: handleAutostart, className: "btn btn-outline", style: { color: "var(--sp-primary)", borderColor: "rgba(13, 148, 136, 0.3)" } }, /* @__PURE__ */ import_react7.default.createElement(Power, { size: 16 }), " \u81EA\u542F\u52A8"), /* @__PURE__ */ import_react7.default.createElement("button", { onClick: () => onAction(service.id, "upgrade"), className: "btn btn-outline", style: { color: "var(--sp-success)", borderColor: "rgba(16, 185, 129, 0.3)" } }, /* @__PURE__ */ import_react7.default.createElement(CircleArrowUp, { size: 16 }), " \u5347\u7EA7"), /* @__PURE__ */ import_react7.default.createElement("button", { onClick: () => setLogsOpen(true), className: "btn btn-outline", style: { color: "var(--sp-primary)", borderColor: "rgba(13, 148, 136, 0.3)" } }, /* @__PURE__ */ import_react7.default.createElement(FileText, { size: 16 }), " \u65E5\u5FD7"), /* @__PURE__ */ import_react7.default.createElement("button", { onClick: handleDelete, className: "btn btn-danger" }, /* @__PURE__ */ import_react7.default.createElement(Trash2, { size: 16 }), " \u53D6\u6D88\u63A5\u7BA1"), /* @__PURE__ */ import_react7.default.createElement("button", { onClick: onUninstall, className: "btn btn-danger", style: { backgroundColor: "var(--sp-error)" } }, /* @__PURE__ */ import_react7.default.createElement(Trash2, { size: 16 }), " \u5F7B\u5E95\u5378\u8F7D (AI)"), /* @__PURE__ */ import_react7.default.createElement(import_react_router_dom.Link, { to: "/deploy", className: "btn btn-outline", style: { textDecoration: "none" } }, /* @__PURE__ */ import_react7.default.createElement(Package, { size: 16 }), " \u90E8\u7F72\u7BA1\u7406"), /* @__PURE__ */ import_react7.default.createElement(import_react_router_dom.Link, { to: "/servers", className: "btn btn-outline", style: { textDecoration: "none" } }, /* @__PURE__ */ import_react7.default.createElement(Server, { size: 16 }), " \u670D\u52A1\u5668")))), logsOpen && /* @__PURE__ */ import_react7.default.createElement(LogsModal, { service, onClose: () => setLogsOpen(false) }));
  }
  function LogsModal({ service, onClose }) {
    const [logs, setLogs] = (0, import_react7.useState)({ action_logs: [], output_log: "" });
    const [loading, setLoading] = (0, import_react7.useState)(true);
    const [sessions, setSessions] = (0, import_react7.useState)([]);
    const [activeSession, setActiveSession] = (0, import_react7.useState)(null);
    const [chatInput, setChatInput] = (0, import_react7.useState)("");
    const [aiStreaming, setAiStreaming] = (0, import_react7.useState)(false);
    const [abortController, setAbortController] = (0, import_react7.useState)(null);
    const [chatTab, setChatTab] = (0, import_react7.useState)("chat");
    const [envMode, setEnvMode] = (0, import_react7.useState)(service.install_mode || "source");
    const chatEndRef = (0, import_react7.useRef)(null);
    (0, import_react7.useEffect)(() => {
      if (chatEndRef.current) {
        chatEndRef.current.scrollIntoView({ behavior: "auto" });
      }
    }, [activeSession?.messages?.length, aiStreaming]);
    (0, import_react7.useEffect)(() => {
      fetchLogs();
      fetchSessions();
    }, [service.id]);
    const fetchLogs = async () => {
      try {
        const res = await import_axios2.default.get(`${API_URL}/services/${service.id}/logs`);
        setLogs(res.data);
      } catch (e) {
        console.error("\u83B7\u53D6\u65E5\u5FD7\u5931\u8D25");
      } finally {
        setLoading(false);
      }
    };
    const fetchSessions = async () => {
      try {
        const res = await import_axios2.default.get(`${API_URL}/ai/sessions/${service.id}`);
        setSessions(res.data);
        const active = res.data.find((s) => s.status === "active");
        if (active) {
          setActiveSession(active);
          setChatTab("chat");
        }
      } catch (e) {
      }
    };
    const startNewSession = async () => {
      try {
        const res = await import_axios2.default.post(`${API_URL}/ai/sessions?service_id=${service.id}&env_mode=${envMode}`);
        await fetchSessions();
        setChatTab("chat");
        const newSessionId = res.data.session_id;
        if (newSessionId) {
          triggerAutoChat(newSessionId);
        }
      } catch (e) {
        alert("\u542F\u52A8\u4F1A\u8BDD\u5931\u8D25");
      }
    };
    const triggerAutoChat = async (sessionId) => {
      setAiStreaming(true);
      const controller = new AbortController();
      setAbortController(controller);
      try {
        const response = await fetch(`${API_URL}/ai/sessions/${sessionId}/chat`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "Authorization": `Bearer ${localStorage.getItem("token")}` },
          body: JSON.stringify({ message: "" }),
          signal: controller.signal
        });
        if (!response.ok) {
          setAiStreaming(false);
          return;
        }
        const reader = response.body.getReader();
        const decoder = new TextDecoder("utf-8");
        let buffer = "";
        let assistantContent = "";
        let tempMessages = [];
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const parts = buffer.split("\n\n");
          buffer = parts.pop();
          for (const part of parts) {
            for (const line of part.split("\n")) {
              if (!line.startsWith("data: ")) continue;
              try {
                const data = JSON.parse(line.slice(6));
                if (data.error) {
                  const isRetry = data.error.includes("\u91CD\u8BD5");
                  tempMessages.push({ role: "system", content: isRetry ? `\u26A0\uFE0F ${data.error}` : `[\u9519\u8BEF] ${data.error}` });
                  if (!isRetry) {
                    setAiStreaming(false);
                    fetchSessions();
                    return;
                  }
                }
                if (data.done) {
                  fetchSessions();
                  setAiStreaming(false);
                  return;
                }
                if (data.content) {
                  assistantContent += data.content;
                  if (tempMessages.length > 0 && tempMessages[tempMessages.length - 1].role === "assistant" && !tempMessages[tempMessages.length - 1].tool_calls?.length) {
                    tempMessages[tempMessages.length - 1].content = assistantContent;
                  } else {
                    tempMessages.push({ role: "assistant", content: assistantContent });
                  }
                }
                if (data.action) {
                  tempMessages.push({ role: "system", content: `\u6267\u884C\u52A8\u4F5C: ${data.action}` });
                  assistantContent = "";
                }
                if (data.action_result) {
                  tempMessages.push({ role: "tool", content: data.action_result });
                  assistantContent = "";
                }
                setActiveSession((prev) => prev ? { ...prev, messages: [...tempMessages] } : null);
              } catch (e) {
              }
            }
          }
        }
      } catch (e) {
      } finally {
        setAiStreaming(false);
        setAbortController(null);
        fetchSessions();
      }
    };
    const sendChatMessage = async (message) => {
      if (!activeSession || aiStreaming) return;
      const updatedMessages = [...activeSession.messages || []];
      if (message) {
        updatedMessages.push({ role: "user", content: message });
      }
      setActiveSession((prev) => prev ? { ...prev, messages: updatedMessages } : null);
      setChatInput("");
      setAiStreaming(true);
      const controller = new AbortController();
      setAbortController(controller);
      try {
        const response = await fetch(`${API_URL}/ai/sessions/${activeSession.id}/chat`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "Authorization": `Bearer ${localStorage.getItem("token")}` },
          body: JSON.stringify({ message }),
          signal: controller.signal
        });
        if (!response.ok) {
          const errText = await response.text();
          updatedMessages.push({ role: "system", content: `[\u9519\u8BEF] HTTP ${response.status}: ${errText}` });
          setActiveSession((prev) => prev ? { ...prev, messages: [...updatedMessages] } : null);
          return;
        }
        const reader = response.body.getReader();
        const decoder = new TextDecoder("utf-8");
        let assistantContent = "";
        let tempMessages = [...updatedMessages];
        let buffer = "";
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const parts = buffer.split("\n\n");
          buffer = parts.pop();
          for (const part of parts) {
            for (const line of part.split("\n")) {
              if (!line.startsWith("data: ")) continue;
              try {
                const data = JSON.parse(line.slice(6));
                if (data.error) {
                  const isRetry = data.error.includes("\u91CD\u8BD5");
                  tempMessages.push({ role: "system", content: isRetry ? `\u26A0\uFE0F ${data.error}` : `[\u9519\u8BEF] ${data.error}` });
                  setActiveSession((prev) => prev ? { ...prev, messages: [...tempMessages] } : null);
                  if (!isRetry) return;
                }
                if (data.done) {
                  fetchSessions();
                  return;
                }
                if (data.content) {
                  assistantContent += data.content;
                  if (tempMessages.length > 0 && tempMessages[tempMessages.length - 1].role === "assistant" && !tempMessages[tempMessages.length - 1].tool_calls?.length) {
                    tempMessages[tempMessages.length - 1].content = assistantContent;
                  } else {
                    tempMessages.push({ role: "assistant", content: assistantContent });
                  }
                }
                if (data.action) {
                  tempMessages.push({ role: "system", content: `\u6267\u884C\u52A8\u4F5C: ${data.action}` });
                  assistantContent = "";
                }
                if (data.action_result) {
                  tempMessages.push({ role: "tool", content: data.action_result });
                  assistantContent = "";
                }
                setActiveSession((prev) => prev ? { ...prev, messages: [...tempMessages] } : null);
              } catch (e) {
              }
            }
          }
        }
        if (buffer.startsWith("data: ")) {
          try {
            const data = JSON.parse(buffer.slice(6));
            if (data.content) {
              assistantContent += data.content;
              if (tempMessages.length > 0 && tempMessages[tempMessages.length - 1].role === "assistant" && !tempMessages[tempMessages.length - 1].tool_calls?.length) {
                tempMessages[tempMessages.length - 1].content = assistantContent;
              } else {
                tempMessages.push({ role: "assistant", content: assistantContent });
              }
              setActiveSession((prev) => prev ? { ...prev, messages: [...tempMessages] } : null);
            }
          } catch (e) {
          }
        }
      } catch (e) {
      } finally {
        setAiStreaming(false);
        setAbortController(null);
        fetchSessions();
      }
    };
    const resolveSession = async (status) => {
      if (!activeSession) return;
      try {
        await import_axios2.default.post(`${API_URL}/ai/sessions/${activeSession.id}/resolve`, { status });
        alert(`\u5DF2\u6807\u8BB0\u4E3A ${status === "resolved" ? "\u5DF2\u89E3\u51B3\u5E76\u6C89\u6DC0\u81F3\u77E5\u8BC6\u5E93" : "\u672A\u89E3\u51B3"}`);
        fetchSessions();
        setActiveSession(null);
        setChatTab("history");
      } catch (e) {
        alert("\u64CD\u4F5C\u5931\u8D25");
      }
    };
    const stopAiTroubleshoot = () => {
      if (abortController) {
        abortController.abort();
        setAiStreaming(false);
        fetchSessions();
      }
    };
    const renderMessage = (msg, idx) => {
      if (msg.role === "system" && idx === 0) return null;
      let isUser = msg.role === "user";
      let isTool = msg.role === "tool" || msg.role === "system" && msg.content.startsWith("\u{1F6E0}\uFE0F");
      return /* @__PURE__ */ import_react7.default.createElement("div", { key: idx, style: {
        display: "flex",
        flexDirection: isUser ? "row-reverse" : "row",
        alignItems: "flex-start",
        gap: "1rem",
        marginBottom: "1rem"
      } }, /* @__PURE__ */ import_react7.default.createElement("div", { style: {
        width: 32,
        height: 32,
        borderRadius: "50%",
        background: isUser ? "var(--sp-primary)" : isTool ? "var(--sp-sidebar-bg)" : "var(--sp-card-bg)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        flexShrink: 0
      } }, isUser ? /* @__PURE__ */ import_react7.default.createElement(Terminal, { size: 16 }) : isTool ? /* @__PURE__ */ import_react7.default.createElement(Terminal, { size: 16 }) : /* @__PURE__ */ import_react7.default.createElement(Bot, { size: 16 })), /* @__PURE__ */ import_react7.default.createElement("div", { style: { maxWidth: "85%" } }, /* @__PURE__ */ import_react7.default.createElement("div", { style: {
        background: isUser ? "var(--sp-primary)" : "var(--sp-border-strong)",
        boxShadow: "0 4px 15px var(--sp-sidebar-bg)",
        backdropFilter: isUser ? "none" : "blur(10px)",
        border: isUser ? "none" : "1px solid var(--sp-border-strong)",
        padding: "1rem 1.25rem",
        borderRadius: "16px",
        borderTopRightRadius: isUser ? "4px" : "16px",
        borderTopLeftRadius: isUser ? "16px" : "4px",
        lineHeight: 1.6,
        fontSize: "0.95rem",
        color: isUser ? "var(--sp-text-on-dark)" : "var(--sp-text-primary)",
        whiteSpace: "pre-wrap",
        wordBreak: "break-word"
      } }, /* @__PURE__ */ import_react7.default.createElement("pre", { style: { margin: 0, fontFamily: "inherit", whiteSpace: "pre-wrap" } }, msg.content || (msg.tool_calls ? "\u6B63\u5728\u8C03\u7528\u5DE5\u5177..." : "")))));
    };
    const resolvedSessions = sessions.filter((s) => s.status === "resolved");
    return /* @__PURE__ */ import_react7.default.createElement("div", { className: "modal-overlay", onClick: onClose }, /* @__PURE__ */ import_react7.default.createElement("div", { className: "modal-content", style: { width: "1200px", maxWidth: "100%", height: "85vh", overflow: "hidden", display: "flex", flexDirection: "column" }, onClick: (e) => e.stopPropagation() }, /* @__PURE__ */ import_react7.default.createElement("div", { style: { padding: "1.5rem", display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: "1px solid var(--sp-border-strong)" } }, /* @__PURE__ */ import_react7.default.createElement("h3", { style: { margin: 0, display: "flex", alignItems: "center", gap: "0.5rem" } }, "\u{1F4DC} ", service.name, " - \u76D1\u63A7\u4E0E AI \u6392\u969C\u5E73\u53F0"), /* @__PURE__ */ import_react7.default.createElement("button", { className: "btn btn-outline", style: { padding: "0.2rem 0.5rem" }, onClick: onClose }, /* @__PURE__ */ import_react7.default.createElement(X, { size: 16 }))), /* @__PURE__ */ import_react7.default.createElement("div", { style: { display: "flex", flex: 1, overflow: "hidden" } }, /* @__PURE__ */ import_react7.default.createElement("div", { style: { flex: 1, padding: "1.5rem", overflowY: "auto", borderRight: "1px solid var(--sp-border-strong)" } }, loading ? /* @__PURE__ */ import_react7.default.createElement("p", null, "\u52A0\u8F7D\u4E2D...") : /* @__PURE__ */ import_react7.default.createElement(import_react7.default.Fragment, null, /* @__PURE__ */ import_react7.default.createElement("h4", { style: { marginBottom: "0.5rem" } }, "\u8FD0\u884C\u8F93\u51FA (\u6700\u8FD1100\u884C)"), /* @__PURE__ */ import_react7.default.createElement("pre", { style: { background: "var(--sp-sidebar-bg)", padding: "1rem", borderRadius: 8, fontSize: "0.85rem", color: "var(--sp-border-strong)", height: "400px", overflowY: "auto", whiteSpace: "pre-wrap", border: "1px solid var(--sp-border-strong)" } }, logs.output_log || "\u6682\u65E0\u8F93\u51FA"), /* @__PURE__ */ import_react7.default.createElement("h4", { style: { marginTop: "1.5rem", marginBottom: "0.5rem" } }, "\u64CD\u4F5C\u8BB0\u5F55"), /* @__PURE__ */ import_react7.default.createElement("table", { className: "custom-table", style: { fontSize: "0.85rem" } }, /* @__PURE__ */ import_react7.default.createElement("thead", null, /* @__PURE__ */ import_react7.default.createElement("tr", null, /* @__PURE__ */ import_react7.default.createElement("th", null, "\u65F6\u95F4"), /* @__PURE__ */ import_react7.default.createElement("th", null, "\u64CD\u4F5C"), /* @__PURE__ */ import_react7.default.createElement("th", null, "\u539F\u56E0"))), /* @__PURE__ */ import_react7.default.createElement("tbody", null, logs.action_logs.map((l) => /* @__PURE__ */ import_react7.default.createElement("tr", { key: l.id }, /* @__PURE__ */ import_react7.default.createElement("td", null, bjTime(l.timestamp)), /* @__PURE__ */ import_react7.default.createElement("td", null, /* @__PURE__ */ import_react7.default.createElement("span", { className: `badge badge-${l.action === "start" ? "success" : l.action === "stop" ? "warning" : l.action === "error" ? "danger" : "default"}` }, l.action)), /* @__PURE__ */ import_react7.default.createElement("td", null, l.reason || "-"))))))), /* @__PURE__ */ import_react7.default.createElement("div", { style: { flex: 1, display: "flex", flexDirection: "column", background: "var(--sp-sidebar-bg)" } }, /* @__PURE__ */ import_react7.default.createElement("div", { style: { display: "flex", borderBottom: "1px solid var(--sp-border-strong)" } }, /* @__PURE__ */ import_react7.default.createElement(
      "button",
      {
        style: { flex: 1, padding: "1rem", background: chatTab === "chat" ? "rgba(13, 148, 136, 0.2)" : "transparent", border: "none", color: "white", cursor: "pointer", borderBottom: chatTab === "chat" ? "2px solid var(--sp-primary)" : "2px solid transparent" },
        onClick: () => setChatTab("chat")
      },
      /* @__PURE__ */ import_react7.default.createElement(MessageSquare, { size: 15, style: { marginRight: "0.3rem", verticalAlign: "-2px" } }),
      "\u5F53\u524D\u6392\u969C\u4F1A\u8BDD"
    ), /* @__PURE__ */ import_react7.default.createElement(
      "button",
      {
        style: { flex: 1, padding: "1rem", background: chatTab === "history" ? "rgba(16, 185, 129, 0.2)" : "transparent", border: "none", color: "white", cursor: "pointer", borderBottom: chatTab === "history" ? "2px solid var(--sp-success)" : "2px solid transparent" },
        onClick: () => setChatTab("history")
      },
      /* @__PURE__ */ import_react7.default.createElement(BookOpen, { size: 15, style: { marginRight: "0.3rem", verticalAlign: "-2px" } }),
      "\u5386\u53F2\u7ECF\u9A8C\u5E93 (",
      resolvedSessions.length,
      ")"
    )), chatTab === "chat" ? /* @__PURE__ */ import_react7.default.createElement("div", { style: { flex: 1, display: "flex", flexDirection: "column", overflow: "hidden" } }, !activeSession ? /* @__PURE__ */ import_react7.default.createElement("div", { style: { flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "2rem", textAlign: "center" } }, /* @__PURE__ */ import_react7.default.createElement("p", { style: { color: "var(--sp-text-muted)", marginBottom: "1.5rem" } }, "\u6CA1\u6709\u6B63\u5728\u8FDB\u884C\u7684\u6392\u969C\u4F1A\u8BDD\u3002"), /* @__PURE__ */ import_react7.default.createElement("div", { style: { marginBottom: "1.5rem", display: "flex", alignItems: "center", gap: "0.5rem" } }, /* @__PURE__ */ import_react7.default.createElement("span", null, "\u5F53\u524D\u73AF\u5883\u9884\u8BBE:"), /* @__PURE__ */ import_react7.default.createElement("select", { className: "form-control", style: { width: "auto" }, value: envMode, onChange: (e) => setEnvMode(e.target.value) }, /* @__PURE__ */ import_react7.default.createElement("option", { value: "source" }, "\u6E90\u7801\u76F4\u63A5\u90E8\u7F72 (systemctl)"), /* @__PURE__ */ import_react7.default.createElement("option", { value: "docker" }, "Docker \u5BB9\u5668\u73AF\u5883 (docker-compose)"))), /* @__PURE__ */ import_react7.default.createElement("button", { className: "btn btn-primary", onClick: startNewSession }, "\u{1F680} \u53D1\u8D77\u65B0\u4E00\u8F6E AI \u6392\u969C")) : /* @__PURE__ */ import_react7.default.createElement(import_react7.default.Fragment, null, /* @__PURE__ */ import_react7.default.createElement("div", { style: { flex: 1, overflowY: "auto", padding: "1.5rem", display: "flex", flexDirection: "column" } }, activeSession.messages?.map((msg, idx) => renderMessage(msg, idx)), aiStreaming && /* @__PURE__ */ import_react7.default.createElement("div", { style: { display: "flex", gap: "1rem", alignItems: "center" } }, /* @__PURE__ */ import_react7.default.createElement("div", { style: { width: 32, height: 32, borderRadius: "50%", background: "var(--sp-card-bg)", display: "flex", alignItems: "center", justifyContent: "center" } }, /* @__PURE__ */ import_react7.default.createElement(Bot, { size: 16 })), /* @__PURE__ */ import_react7.default.createElement("div", { style: { color: "var(--sp-text-muted)", fontSize: "0.9rem", display: "flex", alignItems: "center", gap: "0.5rem" } }, /* @__PURE__ */ import_react7.default.createElement(RefreshCw, { size: 14, className: "animate-spin" }), "AI \u6B63\u5728\u5206\u6790\u5E76\u6267\u884C\u64CD\u4F5C...")), /* @__PURE__ */ import_react7.default.createElement("div", { ref: chatEndRef })), /* @__PURE__ */ import_react7.default.createElement("div", { style: { padding: "1.5rem", background: "var(--sp-border-base)" } }, /* @__PURE__ */ import_react7.default.createElement("div", { style: { display: "flex", gap: "0.5rem", marginBottom: "1rem" } }, /* @__PURE__ */ import_react7.default.createElement("button", { className: "btn btn-outline", style: { fontSize: "0.85rem", padding: "0.4rem 0.75rem", borderColor: "var(--sp-success)", color: "var(--sp-success)", display: "flex", alignItems: "center", gap: "0.3rem" }, onClick: () => resolveSession("resolved") }, /* @__PURE__ */ import_react7.default.createElement(CircleCheck, { size: 15 }), " \u95EE\u9898\u5DF2\u89E3\u51B3\uFF0C\u6C89\u6DC0\u81F3\u7ECF\u9A8C\u5E93"), /* @__PURE__ */ import_react7.default.createElement("button", { className: "btn btn-outline", style: { fontSize: "0.85rem", padding: "0.4rem 0.75rem", borderColor: "var(--sp-error)", color: "var(--sp-error)", display: "flex", alignItems: "center", gap: "0.3rem" }, onClick: () => resolveSession("unresolved") }, /* @__PURE__ */ import_react7.default.createElement(CircleX, { size: 15 }), " \u653E\u5F03\u5F53\u524D\u6392\u969C")), /* @__PURE__ */ import_react7.default.createElement("div", { style: { display: "flex", gap: "0.75rem", background: "var(--sp-border-strong)", border: "1px solid var(--sp-border-strong)", padding: "0.5rem", borderRadius: "24px", boxShadow: "0 8px 32px var(--sp-sidebar-bg)", backdropFilter: "blur(10px)", alignItems: "flex-end" } }, /* @__PURE__ */ import_react7.default.createElement(
      "textarea",
      {
        className: "form-control",
        style: { flex: 1, minHeight: "44px", maxHeight: "150px", resize: "none", background: "transparent", border: "none", padding: "0.75rem 1rem", boxShadow: "none" },
        placeholder: "\u63CF\u8FF0\u60A8\u7684\u6392\u969C\u9700\u6C42 (Shift+Enter \u6362\u884C)...",
        value: chatInput,
        onChange: (e) => setChatInput(e.target.value),
        onKeyDown: (e) => {
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            sendChatMessage(chatInput);
          }
        },
        disabled: aiStreaming
      }
    ), /* @__PURE__ */ import_react7.default.createElement("div", { style: { padding: "0.25rem" } }, aiStreaming ? /* @__PURE__ */ import_react7.default.createElement("button", { className: "btn btn-danger", style: { height: "44px", width: "44px", borderRadius: "50%", padding: 0, display: "flex", alignItems: "center", justifyContent: "center" }, onClick: stopAiTroubleshoot }, /* @__PURE__ */ import_react7.default.createElement(Square, { size: 16, fill: "currentColor" })) : /* @__PURE__ */ import_react7.default.createElement("button", { className: "btn btn-primary", style: { height: "44px", width: "44px", borderRadius: "50%", padding: 0, display: "flex", alignItems: "center", justifyContent: "center", background: chatInput.trim() ? "var(--sp-primary)" : "var(--sp-card-bg)" }, onClick: () => sendChatMessage(chatInput), disabled: !chatInput.trim() }, /* @__PURE__ */ import_react7.default.createElement(Send, { size: 18 }))))))) : /* @__PURE__ */ import_react7.default.createElement("div", { style: { flex: 1, overflowY: "auto", padding: "1.5rem" } }, /* @__PURE__ */ import_react7.default.createElement("p", { style: { color: "var(--sp-text-muted)", fontSize: "0.85rem", marginBottom: "1.5rem" } }, "\u4EE5\u4E0B\u662F\u8BE5\u9879\u76EE\u6210\u529F\u89E3\u51B3\u5E76\u5F52\u6863\u7684\u6392\u969C\u8BB0\u5F55\u3002AI \u5728\u65B0\u6392\u969C\u65F6\u4F1A\u81EA\u52A8\u53C2\u8003\u8FD9\u4E9B\u7ECF\u9A8C\u3002"), resolvedSessions.length === 0 ? /* @__PURE__ */ import_react7.default.createElement("p", { style: { textAlign: "center", opacity: 0.5, marginTop: "2rem" } }, "\u6682\u65E0\u5386\u53F2\u7ECF\u9A8C\u3002") : null, resolvedSessions.map((s) => /* @__PURE__ */ import_react7.default.createElement("div", { key: s.id, style: { background: "var(--sp-border-strong)", padding: "1rem", borderRadius: "8px", marginBottom: "1rem", borderLeft: "4px solid var(--sp-success)" } }, /* @__PURE__ */ import_react7.default.createElement("div", { style: { fontSize: "0.75rem", color: "var(--sp-text-muted)", marginBottom: "0.5rem" } }, "\u8BB0\u5F55\u4E8E: ", bjTime(s.created_at)), /* @__PURE__ */ import_react7.default.createElement("div", { style: { fontSize: "0.9rem", lineHeight: "1.5" } }, s.summary || "\u672A\u751F\u6210\u6458\u8981"), /* @__PURE__ */ import_react7.default.createElement("details", { style: { marginTop: "0.5rem", fontSize: "0.8rem" } }, /* @__PURE__ */ import_react7.default.createElement("summary", { style: { cursor: "pointer", color: "var(--sp-primary)" } }, "\u67E5\u770B\u5B8C\u6574\u5BF9\u8BDD\u4E0A\u4E0B\u6587"), /* @__PURE__ */ import_react7.default.createElement("div", { style: { marginTop: "0.5rem", background: "var(--sp-sidebar-bg)", padding: "0.5rem", borderRadius: "4px", maxHeight: "200px", overflowY: "auto" } }, s.messages?.filter((m) => m.role !== "system").map((m, i) => /* @__PURE__ */ import_react7.default.createElement("div", { key: i, style: { marginBottom: "0.5rem" } }, /* @__PURE__ */ import_react7.default.createElement("strong", { style: { color: m.role === "user" ? "var(--sp-primary)" : "var(--sp-success)" } }, m.role, ": "), /* @__PURE__ */ import_react7.default.createElement("span", null, m.content || "\u8C03\u7528\u4E86\u7CFB\u7EDF\u5DE5\u5177"))))))))))));
  }
  function AIUninstallModal({ service, onClose, onSuccess }) {
    const [step, setStep] = (0, import_react7.useState)("analyze");
    const [analyzing, setAnalyzing] = (0, import_react7.useState)(false);
    const [analysisResult, setAnalysisResult] = (0, import_react7.useState)(null);
    const [stopCommands, setStopCommands] = (0, import_react7.useState)("");
    const [deleteCommands, setDeleteCommands] = (0, import_react7.useState)("");
    const [executing, setExecuting] = (0, import_react7.useState)(false);
    const [terminalOutput, setTerminalOutput] = (0, import_react7.useState)("");
    const terminalRef = (0, import_react7.useRef)(null);
    (0, import_react7.useEffect)(() => {
      if (terminalRef.current) {
        terminalRef.current.scrollTop = terminalRef.current.scrollHeight;
      }
    }, [terminalOutput]);
    const handleAnalyze = async () => {
      setAnalyzing(true);
      try {
        const res = await import_axios2.default.post(`${API_URL}/deploy/ai-uninstall-analyze/${service.id}`);
        setAnalysisResult(res.data);
        setStopCommands(res.data.stop_commands || "");
        setDeleteCommands(res.data.delete_commands || "");
        setStep("confirm");
      } catch (err) {
        alert(`AI \u5206\u6790\u5931\u8D25: ${err.response?.data?.detail || err.message}`);
      } finally {
        setAnalyzing(false);
      }
    };
    const handleExecute = () => {
      if (!window.confirm(`\u26A0\uFE0F \u5373\u5C06\u7531 AI \u5168\u6743\u6267\u884C\u5378\u8F7D\u300C${service.name}\u300D\uFF0C\u8BE5\u64CD\u4F5C\u4E0D\u53EF\u9006\uFF01\u662F\u5426\u7EE7\u7EED\uFF1F`)) return;
      setStep("terminal");
      setExecuting(true);
      setTerminalOutput("\u{1F5D1}\uFE0F \u6B63\u5728\u5EFA\u7ACB AI \u8FD0\u7EF4\u8FDE\u63A5\uFF0C\u51C6\u5907\u6267\u884C\u5378\u8F7D...\n");
      const formData = new FormData();
      formData.append("stop_commands", stopCommands);
      formData.append("delete_commands", deleteCommands);
      fetch(`${API_URL}/deploy/ai-uninstall-execute/${service.id}`, {
        method: "POST",
        headers: { "Authorization": `Bearer ${localStorage.getItem("token")}` },
        body: formData
      }).then(async (response) => {
        if (!response.ok) {
          const errText = await response.text();
          setTerminalOutput((prev) => prev + `
\u274C [\u9519\u8BEF] HTTP ${response.status}: ${errText}`);
          setExecuting(false);
          return;
        }
        const reader = response.body.getReader();
        const decoder = new TextDecoder("utf-8");
        let buffer = "";
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const parts = buffer.split("\n\n");
          buffer = parts.pop();
          for (const part of parts) {
            for (const line of part.split("\n")) {
              if (!line.startsWith("data: ")) continue;
              const dataStr = line.slice(6);
              if (dataStr === "[DONE]") {
                setTerminalOutput((prev) => prev + "\n\n\u2705 \u5378\u8F7D\u6D41\u7A0B\u5DF2\u5B8C\u6210\uFF01");
                setExecuting(false);
                setTimeout(() => onSuccess(), 1500);
                return;
              }
              try {
                const data = JSON.parse(dataStr);
                if (data.error) {
                  setTerminalOutput((prev) => prev + `
\u274C [\u9519\u8BEF] ${data.error}`);
                } else if (data.content) {
                  setTerminalOutput((prev) => prev + data.content);
                } else if (data.action) {
                  setTerminalOutput((prev) => prev + `
\u26A1 ${data.action}
`);
                } else if (data.action_result) {
                  setTerminalOutput((prev) => prev + `
${data.action_result}
`);
                }
              } catch (e) {
              }
            }
          }
        }
        if (buffer.startsWith("data: ")) {
          const dataStr = buffer.slice(6);
          if (dataStr === "[DONE]") {
            setTerminalOutput((prev) => prev + "\n\n\u2705 \u5378\u8F7D\u6D41\u7A0B\u5DF2\u5B8C\u6210\uFF01");
            setExecuting(false);
            setTimeout(() => onSuccess(), 1500);
            return;
          }
          try {
            const data = JSON.parse(dataStr);
            if (data.content) setTerminalOutput((prev) => prev + data.content);
          } catch (e) {
          }
        }
        setExecuting(false);
      }).catch((err) => {
        setTerminalOutput((prev) => prev + `

\u274C \u8FDE\u63A5\u5F02\u5E38: ${err.message}`);
        setExecuting(false);
      });
    };
    return /* @__PURE__ */ import_react7.default.createElement("div", { className: "modal-overlay", onClick: onClose }, /* @__PURE__ */ import_react7.default.createElement("div", { className: "modal-content", style: { width: "700px", maxWidth: "100%", maxHeight: "90vh", overflow: "auto" }, onClick: (e) => e.stopPropagation() }, /* @__PURE__ */ import_react7.default.createElement("div", { style: { padding: "1.5rem", display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: "1px solid var(--sp-border-strong)" } }, /* @__PURE__ */ import_react7.default.createElement("h3", { style: { margin: 0, display: "flex", alignItems: "center", gap: "0.5rem", color: "var(--sp-error)" } }, "\u{1F5D1}\uFE0F AI \u5168\u81EA\u52A8\u8F85\u52A9\u5378\u8F7D - ", service.name), /* @__PURE__ */ import_react7.default.createElement("button", { className: "btn btn-outline", style: { padding: "0.2rem 0.5rem" }, onClick: onClose }, /* @__PURE__ */ import_react7.default.createElement(X, { size: 16 }))), /* @__PURE__ */ import_react7.default.createElement("div", { style: { padding: "1.5rem" } }, step === "analyze" && /* @__PURE__ */ import_react7.default.createElement("div", null, /* @__PURE__ */ import_react7.default.createElement("div", { style: { background: "rgba(239,68,68,0.1)", border: "1px solid rgba(239,68,68,0.3)", borderRadius: 8, padding: "1rem", marginBottom: "1.5rem" } }, /* @__PURE__ */ import_react7.default.createElement("p", { style: { margin: 0, fontSize: "0.9rem", color: "var(--sp-error)" } }, "\u26A0\uFE0F \u6B64\u64CD\u4F5C\u5C06\u5F7B\u5E95\u5378\u8F7D\u670D\u52A1\u5E76\u5220\u9664\u90E8\u7F72\u6587\u4EF6\uFF0C", /* @__PURE__ */ import_react7.default.createElement("strong", null, "\u4E0D\u53EF\u9006"), "\uFF01AI \u5C06\u5148\u5206\u6790\u5378\u8F7D\u65B9\u6848\u4F9B\u60A8\u786E\u8BA4\u3002")), /* @__PURE__ */ import_react7.default.createElement("div", { style: { marginBottom: "1.5rem" } }, /* @__PURE__ */ import_react7.default.createElement("p", null, /* @__PURE__ */ import_react7.default.createElement("strong", null, "\u670D\u52A1\u540D\u79F0:"), " ", service.name), /* @__PURE__ */ import_react7.default.createElement("p", null, /* @__PURE__ */ import_react7.default.createElement("strong", null, "\u90E8\u7F72\u8DEF\u5F84:"), " ", /* @__PURE__ */ import_react7.default.createElement("code", { style: { background: "var(--sp-primary-light)", color: "var(--sp-text-primary)", padding: "2px 6px", borderRadius: 4 } }, service.deploy_path)), /* @__PURE__ */ import_react7.default.createElement("p", null, /* @__PURE__ */ import_react7.default.createElement("strong", null, "\u542F\u52A8\u547D\u4EE4:"), " ", /* @__PURE__ */ import_react7.default.createElement("code", { style: { background: "var(--sp-primary-light)", color: "var(--sp-text-primary)", padding: "2px 6px", borderRadius: 4 } }, service.start_command)), /* @__PURE__ */ import_react7.default.createElement("p", null, /* @__PURE__ */ import_react7.default.createElement("strong", null, "\u90E8\u7F72\u6A21\u5F0F:"), " ", /* @__PURE__ */ import_react7.default.createElement("span", { className: `badge badge-${service.install_mode === "docker" ? "primary" : "default"}` }, service.install_mode === "docker" ? "Docker \u5BB9\u5668" : "\u6E90\u7801\u539F\u751F"))), /* @__PURE__ */ import_react7.default.createElement("button", { className: "btn", style: { width: "100%", padding: "0.75rem", background: "var(--sp-error)", color: "white", border: "none" }, onClick: handleAnalyze, disabled: analyzing }, analyzing ? "AI \u6B63\u5728\u5206\u6790\u5378\u8F7D\u65B9\u6848..." : "\u8BA9 AI \u5206\u6790\u5378\u8F7D\u65B9\u6848")), step === "confirm" && analysisResult && /* @__PURE__ */ import_react7.default.createElement("div", null, /* @__PURE__ */ import_react7.default.createElement("div", { style: { background: "rgba(13, 148, 136,0.08)", borderRadius: 8, padding: "1rem", marginBottom: "1.5rem", borderLeft: "4px solid var(--sp-primary)" } }, /* @__PURE__ */ import_react7.default.createElement("p", { style: { margin: 0, fontSize: "0.85rem", color: "var(--sp-text-muted)", marginBottom: "0.5rem" } }, "AI \u63A8\u7406\u8FC7\u7A0B:"), /* @__PURE__ */ import_react7.default.createElement("p", { style: { margin: 0, fontSize: "0.9rem" } }, analysisResult.reasoning)), /* @__PURE__ */ import_react7.default.createElement("div", { className: "form-group", style: { marginBottom: "1rem" } }, /* @__PURE__ */ import_react7.default.createElement("label", { className: "form-label", style: { color: "var(--sp-warning)" } }, "\u505C\u6B62\u8FDB\u7A0B\u547D\u4EE4 (\u53EF\u7F16\u8F91)"), /* @__PURE__ */ import_react7.default.createElement(
      "textarea",
      {
        className: "form-control",
        value: stopCommands,
        onChange: (e) => setStopCommands(e.target.value),
        rows: 3,
        style: { fontFamily: "monospace", fontSize: "0.85rem" }
      }
    )), /* @__PURE__ */ import_react7.default.createElement("div", { className: "form-group", style: { marginBottom: "1.5rem" } }, /* @__PURE__ */ import_react7.default.createElement("label", { className: "form-label", style: { color: "var(--sp-error)" } }, "\u5220\u9664\u6587\u4EF6\u547D\u4EE4 (\u53EF\u7F16\u8F91)"), /* @__PURE__ */ import_react7.default.createElement(
      "textarea",
      {
        className: "form-control",
        value: deleteCommands,
        onChange: (e) => setDeleteCommands(e.target.value),
        rows: 3,
        style: { fontFamily: "monospace", fontSize: "0.85rem" }
      }
    )), /* @__PURE__ */ import_react7.default.createElement("div", { style: { display: "flex", gap: "1rem" } }, /* @__PURE__ */ import_react7.default.createElement("button", { className: "btn btn-outline", style: { flex: 1, padding: "0.75rem" }, onClick: () => setStep("analyze") }, "\u8FD4\u56DE\u91CD\u65B0\u5206\u6790"), /* @__PURE__ */ import_react7.default.createElement("button", { className: "btn", style: { flex: 1.5, padding: "0.75rem", background: "var(--sp-error)", color: "white", border: "none" }, onClick: handleExecute }, "\u786E\u8BA4\u5E76\u7531 AI \u6267\u884C\u5378\u8F7D"))), step === "terminal" && /* @__PURE__ */ import_react7.default.createElement("div", null, /* @__PURE__ */ import_react7.default.createElement("p", { style: { color: "var(--sp-text-muted)", marginBottom: "1rem", fontSize: "0.9rem" } }, "AI \u8FD0\u7EF4\u52A9\u624B\u6B63\u5728\u6267\u884C\u5378\u8F7D\u64CD\u4F5C\uFF0C\u8BF7\u52FF\u5173\u95ED\u6B64\u7A97\u53E3\u3002"), /* @__PURE__ */ import_react7.default.createElement(
      "div",
      {
        ref: terminalRef,
        style: {
          background: "var(--sp-text-primary)",
          color: "var(--sp-border-strong)",
          padding: "1rem",
          borderRadius: 8,
          fontFamily: "monospace",
          whiteSpace: "pre-wrap",
          height: "400px",
          overflowY: "auto",
          border: "1px solid var(--sp-border-strong)",
          fontSize: "0.85rem"
        }
      },
      terminalOutput || "\u7B49\u5F85 AI \u54CD\u5E94..."
    ), /* @__PURE__ */ import_react7.default.createElement("div", { style: { marginTop: "1.5rem", display: "flex", gap: "1rem" } }, /* @__PURE__ */ import_react7.default.createElement("button", { className: "btn btn-primary", onClick: onSuccess, disabled: executing }, executing ? "\u5378\u8F7D\u8FDB\u884C\u4E2D..." : "\u2705 \u5378\u8F7D\u5B8C\u6210\uFF0C\u5173\u95ED\u7A97\u53E3"))))));
  }
  function ImportModal({ onClose, onImported, onRefreshed }) {
    const [tab, setTab] = (0, import_react7.useState)("scan");
    const [servers, setServers] = (0, import_react7.useState)([]);
    const [selectedServerId, setSelectedServerId] = (0, import_react7.useState)(null);
    (0, import_react7.useEffect)(() => {
      import_axios2.default.get(`${API_URL}/servers`).then((r) => {
        setServers(r.data || []);
      }).catch(() => {
      });
    }, []);
    return /* @__PURE__ */ import_react7.default.createElement(
      "div",
      {
        style: {
          position: "fixed",
          inset: 0,
          zIndex: 1e3,
          background: "var(--sp-sidebar-bg)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: "1.5rem"
        },
        onClick: onClose
      },
      /* @__PURE__ */ import_react7.default.createElement(
        "div",
        {
          className: "sp-card",
          style: { width: "min(920px, 100%)", maxHeight: "90vh", overflow: "auto", padding: "1.5rem 1.75rem" },
          onClick: (e) => e.stopPropagation()
        },
        /* @__PURE__ */ import_react7.default.createElement("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1.25rem" } }, /* @__PURE__ */ import_react7.default.createElement("h3", { style: { margin: 0, display: "flex", alignItems: "center", gap: 8 } }, /* @__PURE__ */ import_react7.default.createElement(Link2, { size: 22, color: "var(--sp-primary)" }), " \u63A5\u7BA1\u5DF2\u6709\u670D\u52A1"), /* @__PURE__ */ import_react7.default.createElement("button", { className: "btn btn-outline", style: { padding: "0.35rem 0.6rem" }, onClick: onClose }, /* @__PURE__ */ import_react7.default.createElement(X, { size: 18 }))),
        /* @__PURE__ */ import_react7.default.createElement("div", { style: { display: "flex", gap: "0.75rem", alignItems: "center", marginBottom: "1rem", flexWrap: "wrap" } }, /* @__PURE__ */ import_react7.default.createElement("div", { style: { display: "flex", gap: "0.5rem" } }, /* @__PURE__ */ import_react7.default.createElement(
          "button",
          {
            className: `btn ${tab === "scan" ? "btn-primary" : "btn-outline"}`,
            onClick: () => setTab("scan"),
            style: { display: "inline-flex", alignItems: "center", gap: 6 }
          },
          /* @__PURE__ */ import_react7.default.createElement(Search, { size: 16 }),
          " \u626B\u63CF\u63A5\u7BA1"
        ), /* @__PURE__ */ import_react7.default.createElement(
          "button",
          {
            className: `btn ${tab === "path" ? "btn-primary" : "btn-outline"}`,
            onClick: () => setTab("path"),
            style: { display: "inline-flex", alignItems: "center", gap: 6 }
          },
          /* @__PURE__ */ import_react7.default.createElement(FolderOpen, { size: 16 }),
          " \u4ECE\u90E8\u7F72\u76EE\u5F55"
        ), /* @__PURE__ */ import_react7.default.createElement(
          "button",
          {
            className: `btn ${tab === "systemd" ? "btn-primary" : "btn-outline"}`,
            onClick: () => setTab("systemd"),
            style: { display: "inline-flex", alignItems: "center", gap: 6 }
          },
          /* @__PURE__ */ import_react7.default.createElement(Server, { size: 16 }),
          " \u4ECE systemctl \u5355\u5143"
        )), /* @__PURE__ */ import_react7.default.createElement("div", { style: { display: "flex", alignItems: "center", gap: "0.4rem", marginLeft: "auto" } }, /* @__PURE__ */ import_react7.default.createElement(Server, { size: 14, style: { color: "var(--sp-text-muted)", flexShrink: 0 } }), /* @__PURE__ */ import_react7.default.createElement(
          "select",
          {
            value: selectedServerId || "",
            onChange: (e) => setSelectedServerId(e.target.value ? Number(e.target.value) : null),
            style: {
              background: "var(--sp-input-bg)",
              border: "1px solid var(--sp-border-base)",
              borderRadius: 6,
              color: "var(--sp-text-primary)",
              padding: "0.4rem 0.6rem",
              fontSize: "0.8rem"
            }
          },
          /* @__PURE__ */ import_react7.default.createElement("option", { value: "", style: { background: "var(--sp-card-bg)", color: "var(--sp-text-primary)" } }, "\u672C\u673A"),
          servers.map((s) => /* @__PURE__ */ import_react7.default.createElement("option", { key: s.id, value: s.id, style: { background: "var(--sp-card-bg)", color: "var(--sp-text-primary)" } }, s.name, " (", s.host, ")"))
        ))),
        /* @__PURE__ */ import_react7.default.createElement(
          ErrorBoundary,
          {
            fallback: ({ error, onReset }) => /* @__PURE__ */ import_react7.default.createElement("div", { style: { padding: "2rem 1.5rem", textAlign: "center" } }, /* @__PURE__ */ import_react7.default.createElement("p", { style: { fontWeight: 600, marginBottom: "0.75rem", color: "var(--sp-error)" } }, "\u63A5\u7BA1\u9762\u677F\u52A0\u8F7D\u5931\u8D25"), /* @__PURE__ */ import_react7.default.createElement("p", { style: { fontSize: "0.85rem", color: "var(--sp-text-muted)", marginBottom: "1.25rem", wordBreak: "break-word", whiteSpace: "pre-wrap" } }, error?.message || "\u53D1\u751F\u672A\u77E5\u9519\u8BEF"), /* @__PURE__ */ import_react7.default.createElement("div", { style: { display: "flex", gap: "0.75rem", justifyContent: "center" } }, /* @__PURE__ */ import_react7.default.createElement("button", { className: "btn btn-outline", onClick: onReset }, "\u91CD\u8BD5"), /* @__PURE__ */ import_react7.default.createElement("button", { className: "btn btn-primary", onClick: () => setTab("path") }, "\u8FD4\u56DE\u76EE\u5F55\u63A5\u7BA1")))
          },
          tab === "scan" && /* @__PURE__ */ import_react7.default.createElement(ScanTakeover, { serverId: selectedServerId, onImported, onRefreshed }),
          tab === "path" && /* @__PURE__ */ import_react7.default.createElement(ImportByPath, { onImported, serverId: selectedServerId }),
          tab === "systemd" && /* @__PURE__ */ import_react7.default.createElement(ImportBySystemd, { onImported, serverId: selectedServerId })
        )
      )
    );
  }
  function ImportByPath({ onImported, serverId }) {
    const [projects, setProjects] = (0, import_react7.useState)([]);
    const [roots, setRoots] = (0, import_react7.useState)([]);
    const [loading, setLoading] = (0, import_react7.useState)(true);
    const [customRoot, setCustomRoot] = (0, import_react7.useState)("");
    const [manualPath, setManualPath] = (0, import_react7.useState)("");
    const [form, setForm] = (0, import_react7.useState)({
      name: "",
      deploy_path: "",
      start_command: "",
      language: "",
      systemd_unit: "",
      create_unit_if_missing: true,
      start_now: false
    });
    const [probing, setProbing] = (0, import_react7.useState)(false);
    const [submitting, setSubmitting] = (0, import_react7.useState)(false);
    const [probeInfo, setProbeInfo] = (0, import_react7.useState)(null);
    const loadProjects = async (root) => {
      setLoading(true);
      try {
        const res = await import_axios2.default.get(`${API_URL}/services/discover/paths`, {
          params: { ...root ? { root } : {}, ...serverId ? { server_id: serverId } : {} }
        });
        setProjects(res.data.projects || []);
        setRoots(res.data.roots || []);
      } catch (err) {
        alert(`\u626B\u63CF\u76EE\u5F55\u5931\u8D25: ${err.response?.data?.detail || err.message}`);
      } finally {
        setLoading(false);
      }
    };
    (0, import_react7.useEffect)(() => {
      loadProjects();
    }, [serverId]);
    const applyProbe = (data, path) => {
      setProbeInfo(data);
      setForm((f) => ({
        ...f,
        name: data.suggested_name || f.name || "",
        deploy_path: path || data.path,
        language: data.language || "",
        start_command: data.start_command || "",
        systemd_unit: data.has_systemd_unit ? data.suggested_name || "" : f.systemd_unit || data.suggested_name || "",
        create_unit_if_missing: !data.has_systemd_unit
      }));
    };
    const selectProject = async (p) => {
      setProbing(true);
      try {
        const res = await import_axios2.default.get(`${API_URL}/services/probe`, { params: { path: p.path, ...serverId ? { server_id: serverId } : {} } });
        applyProbe(res.data, p.path);
      } catch (err) {
        setForm((f) => ({
          ...f,
          name: p.name,
          deploy_path: p.path,
          language: p.language,
          start_command: p.start_command,
          systemd_unit: p.name,
          create_unit_if_missing: !p.has_systemd
        }));
        setProbeInfo(null);
      } finally {
        setProbing(false);
      }
    };
    const probeManual = async () => {
      if (!manualPath.trim()) {
        alert("\u8BF7\u8F93\u5165\u7EDD\u5BF9\u8DEF\u5F84\uFF0C\u4F8B\u5982 /opt/services/my-api");
        return;
      }
      setProbing(true);
      try {
        const res = await import_axios2.default.get(`${API_URL}/services/probe`, { params: { path: manualPath.trim(), ...serverId ? { server_id: serverId } : {} } });
        applyProbe(res.data, manualPath.trim());
      } catch (err) {
        alert(`\u63A2\u6D4B\u5931\u8D25: ${err.response?.data?.detail || err.message}`);
      } finally {
        setProbing(false);
      }
    };
    const handleSubmit = async () => {
      if (!form.name.trim() || !form.deploy_path.trim()) {
        alert("\u8BF7\u586B\u5199\u670D\u52A1\u540D\u4E0E\u90E8\u7F72\u8DEF\u5F84");
        return;
      }
      setSubmitting(true);
      try {
        await import_axios2.default.post(`${API_URL}/services/import/path`, {
          name: form.name.trim(),
          deploy_path: form.deploy_path.trim(),
          start_command: form.start_command.trim() || null,
          language: form.language || null,
          systemd_unit: form.systemd_unit.trim() || null,
          create_unit_if_missing: form.create_unit_if_missing,
          start_now: form.start_now,
          version: "imported",
          ...serverId ? { server_id: serverId } : {}
        });
        alert("\u63A5\u7BA1\u6210\u529F\uFF01\u53EF\u5728\u770B\u677F\u4E2D\u542F\u505C\u8BE5\u670D\u52A1\u3002");
        onImported();
      } catch (err) {
        alert(`\u63A5\u7BA1\u5931\u8D25: ${err.response?.data?.detail || err.message}`);
      } finally {
        setSubmitting(false);
      }
    };
    return /* @__PURE__ */ import_react7.default.createElement("div", null, /* @__PURE__ */ import_react7.default.createElement("p", { style: { fontSize: "0.9rem", marginBottom: "1rem" } }, "\u6307\u5B9A\u670D\u52A1\u5668\u4E0A\u5DF2\u90E8\u7F72\u9879\u76EE\u7684\u76EE\u5F55\u3002\u7CFB\u7EDF\u4F1A\u68C0\u6D4B\u8BED\u8A00\u4E0E\u542F\u52A8\u547D\u4EE4\uFF1B\u82E5\u5DF2\u6709\u540C\u540D systemd \u5355\u5143\u5C06\u76F4\u63A5\u7ED1\u5B9A\uFF0C\u4E0D\u4F1A\u6539\u5199 unit \u6587\u4EF6\u3002"), /* @__PURE__ */ import_react7.default.createElement("div", { style: { display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1.25rem" } }, /* @__PURE__ */ import_react7.default.createElement("div", null, /* @__PURE__ */ import_react7.default.createElement("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.75rem" } }, /* @__PURE__ */ import_react7.default.createElement("strong", null, "\u53EF\u626B\u63CF\u9879\u76EE"), /* @__PURE__ */ import_react7.default.createElement("button", { className: "btn btn-outline", style: { padding: "0.3rem 0.6rem", fontSize: "0.75rem" }, onClick: () => loadProjects() }, /* @__PURE__ */ import_react7.default.createElement(RefreshCw, { size: 14 }), " \u5237\u65B0")), /* @__PURE__ */ import_react7.default.createElement("p", { style: { fontSize: "0.75rem", marginBottom: "0.5rem" } }, "\u626B\u63CF\u6839: ", (roots || []).join(" , ") || "\uFF08\u914D\u7F6E\u4E2D\u7684 deploy_root / workspace\uFF09"), /* @__PURE__ */ import_react7.default.createElement("div", { style: { display: "flex", gap: 8, marginBottom: "0.75rem" } }, /* @__PURE__ */ import_react7.default.createElement(
      "input",
      {
        className: "form-control",
        placeholder: "\u81EA\u5B9A\u4E49\u626B\u63CF\u6839\u8DEF\u5F84",
        value: customRoot,
        onChange: (e) => setCustomRoot(e.target.value)
      }
    ), /* @__PURE__ */ import_react7.default.createElement("button", { className: "btn btn-outline", onClick: () => loadProjects(customRoot.trim() || void 0) }, "\u626B\u63CF")), /* @__PURE__ */ import_react7.default.createElement("div", { style: { display: "flex", gap: 8, marginBottom: "0.75rem" } }, /* @__PURE__ */ import_react7.default.createElement(
      "input",
      {
        className: "form-control",
        placeholder: "\u6216\u76F4\u63A5\u8F93\u5165\u7EDD\u5BF9\u8DEF\u5F84 /opt/...",
        value: manualPath,
        onChange: (e) => setManualPath(e.target.value)
      }
    ), /* @__PURE__ */ import_react7.default.createElement("button", { className: "btn btn-outline", onClick: probeManual, disabled: probing }, /* @__PURE__ */ import_react7.default.createElement(Search, { size: 14 }), " \u63A2\u6D4B")), /* @__PURE__ */ import_react7.default.createElement("div", { style: { maxHeight: 280, overflowY: "auto", display: "flex", flexDirection: "column", gap: 6 } }, loading ? /* @__PURE__ */ import_react7.default.createElement("p", { style: { fontSize: "0.875rem" } }, "\u626B\u63CF\u4E2D...") : projects.length === 0 ? /* @__PURE__ */ import_react7.default.createElement("p", { style: { fontSize: "0.875rem", color: "var(--sp-text-muted)" } }, "\u672A\u53D1\u73B0\u9879\u76EE\uFF0C\u8BF7\u7528\u4E0A\u65B9\u624B\u52A8\u8DEF\u5F84\u63A2\u6D4B\u3002") : projects.map((p) => /* @__PURE__ */ import_react7.default.createElement(
      "button",
      {
        key: p.path,
        type: "button",
        onClick: () => selectProject(p),
        style: {
          textAlign: "left",
          padding: "0.65rem 0.75rem",
          borderRadius: 8,
          border: form.deploy_path === p.path ? "1px solid rgba(13, 148, 136,0.5)" : "1px solid transparent",
          background: form.deploy_path === p.path ? "rgba(13, 148, 136,0.15)" : "var(--sp-sidebar-bg)",
          color: "var(--sp-text-primary)",
          cursor: "pointer"
        }
      },
      /* @__PURE__ */ import_react7.default.createElement("div", { style: { fontWeight: 600, fontSize: "0.9rem" } }, p.name),
      /* @__PURE__ */ import_react7.default.createElement("div", { style: { fontSize: "0.75rem", color: "var(--sp-text-muted)", wordBreak: "break-all" } }, p.path),
      /* @__PURE__ */ import_react7.default.createElement("div", { style: { marginTop: 4, display: "flex", gap: 6 } }, /* @__PURE__ */ import_react7.default.createElement("span", { className: "badge badge-default", style: { fontSize: "0.65rem" } }, p.language), p.has_systemd && /* @__PURE__ */ import_react7.default.createElement("span", { className: "badge badge-success", style: { fontSize: "0.65rem" } }, "\u6709 unit"))
    )))), /* @__PURE__ */ import_react7.default.createElement("div", null, /* @__PURE__ */ import_react7.default.createElement("strong", { style: { display: "block", marginBottom: "0.75rem" } }, "\u63A5\u7BA1\u53C2\u6570 ", probing && /* @__PURE__ */ import_react7.default.createElement("span", { style: { color: "var(--sp-text-muted)", fontWeight: 400 } }, "\u63A2\u6D4B\u4E2D...")), /* @__PURE__ */ import_react7.default.createElement("div", { className: "form-group", style: { marginBottom: "0.75rem" } }, /* @__PURE__ */ import_react7.default.createElement("label", { className: "form-label" }, "\u670D\u52A1\u540D\u79F0"), /* @__PURE__ */ import_react7.default.createElement("input", { className: "form-control", value: form.name, onChange: (e) => setForm({ ...form, name: e.target.value }), placeholder: "my-api" })), /* @__PURE__ */ import_react7.default.createElement("div", { className: "form-group", style: { marginBottom: "0.75rem" } }, /* @__PURE__ */ import_react7.default.createElement("label", { className: "form-label" }, "\u90E8\u7F72\u8DEF\u5F84"), /* @__PURE__ */ import_react7.default.createElement("input", { className: "form-control", value: form.deploy_path, onChange: (e) => setForm({ ...form, deploy_path: e.target.value }), placeholder: "/opt/services/my-api" })), /* @__PURE__ */ import_react7.default.createElement("div", { className: "form-group", style: { marginBottom: "0.75rem" } }, /* @__PURE__ */ import_react7.default.createElement("label", { className: "form-label" }, "\u8BED\u8A00"), /* @__PURE__ */ import_react7.default.createElement("input", { className: "form-control", value: form.language, onChange: (e) => setForm({ ...form, language: e.target.value }), placeholder: "\u81EA\u52A8\u68C0\u6D4B" })), /* @__PURE__ */ import_react7.default.createElement("div", { className: "form-group", style: { marginBottom: "0.75rem" } }, /* @__PURE__ */ import_react7.default.createElement("label", { className: "form-label" }, "\u542F\u52A8\u547D\u4EE4"), /* @__PURE__ */ import_react7.default.createElement("input", { className: "form-control", value: form.start_command, onChange: (e) => setForm({ ...form, start_command: e.target.value }), placeholder: "python main.py / npm start ..." })), /* @__PURE__ */ import_react7.default.createElement("div", { className: "form-group", style: { marginBottom: "0.75rem" } }, /* @__PURE__ */ import_react7.default.createElement("label", { className: "form-label" }, "systemctl \u5355\u5143\u540D\uFF08\u4E0D\u542B .service\uFF09"), /* @__PURE__ */ import_react7.default.createElement("input", { className: "form-control", value: form.systemd_unit, onChange: (e) => setForm({ ...form, systemd_unit: e.target.value }), placeholder: "\u9ED8\u8BA4\u4E0E\u670D\u52A1\u540D\u76F8\u540C" })), probeInfo && /* @__PURE__ */ import_react7.default.createElement("p", { style: { fontSize: "0.8rem", marginBottom: "0.75rem", color: "var(--sp-text-muted)" } }, probeInfo.command_reason, probeInfo.has_systemd_unit ? " \xB7 \u5DF2\u68C0\u6D4B\u5230\u73B0\u6709 unit\uFF0C\u5C06\u7ED1\u5B9A\u4E0D\u6539\u5199" : " \xB7 \u65E0\u73B0\u6709 unit\uFF0C\u53EF\u9996\u6B21\u542F\u52A8\u65F6\u521B\u5EFA"), /* @__PURE__ */ import_react7.default.createElement("label", { style: { display: "flex", alignItems: "center", gap: 8, marginBottom: 8, fontSize: "0.875rem", color: "var(--sp-text-muted)" } }, /* @__PURE__ */ import_react7.default.createElement(
      "input",
      {
        type: "checkbox",
        checked: form.create_unit_if_missing,
        onChange: (e) => setForm({ ...form, create_unit_if_missing: e.target.checked })
      }
    ), "\u82E5\u65E0 systemctl \u5355\u5143\u5219\u5141\u8BB8\u9762\u677F\u521B\u5EFA"), /* @__PURE__ */ import_react7.default.createElement("label", { style: { display: "flex", alignItems: "center", gap: 8, marginBottom: "1rem", fontSize: "0.875rem", color: "var(--sp-text-muted)" } }, /* @__PURE__ */ import_react7.default.createElement(
      "input",
      {
        type: "checkbox",
        checked: form.start_now,
        onChange: (e) => setForm({ ...form, start_now: e.target.checked })
      }
    ), "\u63A5\u7BA1\u540E\u7ACB\u5373\u542F\u52A8"), /* @__PURE__ */ import_react7.default.createElement("button", { className: "btn btn-primary", style: { width: "100%", padding: "0.75rem" }, onClick: handleSubmit, disabled: submitting }, submitting ? "\u63D0\u4EA4\u4E2D..." : "\u786E\u8BA4\u63A5\u7BA1"))));
  }
  function ImportBySystemd({ onImported, serverId }) {
    const [units, setUnits] = (0, import_react7.useState)([]);
    const [loading, setLoading] = (0, import_react7.useState)(true);
    const [search, setSearch] = (0, import_react7.useState)("");
    const [manualUnit, setManualUnit] = (0, import_react7.useState)("");
    const [selected, setSelected] = (0, import_react7.useState)(null);
    const [name, setName] = (0, import_react7.useState)("");
    const [submitting, setSubmitting] = (0, import_react7.useState)(false);
    const loadUnits = async () => {
      setLoading(true);
      try {
        const res = await import_axios2.default.get(`${API_URL}/services/discover/systemd`, {
          params: serverId ? { server_id: serverId } : {}
        });
        setUnits(res.data.units || []);
      } catch (err) {
        alert(`\u5217\u51FA systemctl \u5355\u5143\u5931\u8D25: ${err.response?.data?.detail || err.message}\uFF08Windows \u5F00\u53D1\u73AF\u5883\u4F1A\u4E3A\u7A7A\uFF0C\u8BF7\u5728 Linux \u670D\u52A1\u5668\u4E0A\u4F7F\u7528\uFF09`);
        setUnits([]);
      } finally {
        setLoading(false);
      }
    };
    (0, import_react7.useEffect)(() => {
      loadUnits();
    }, [serverId]);
    const selectUnit = async (u) => {
      setSelected(u);
      setName(u.unit_name);
    };
    const probeManual = async () => {
      if (!manualUnit.trim()) return;
      try {
        const res = await import_axios2.default.get(`${API_URL}/services/probe-systemd`, {
          params: { unit_name: manualUnit.trim(), ...serverId ? { server_id: serverId } : {} }
        });
        setSelected(res.data);
        setName(res.data.unit_name);
      } catch (err) {
        alert(`\u89E3\u6790\u5931\u8D25: ${err.response?.data?.detail || err.message}`);
      }
    };
    const handleSubmit = async () => {
      if (!selected?.unit_name && !manualUnit.trim()) {
        alert("\u8BF7\u9009\u62E9\u6216\u8F93\u5165 systemctl \u5355\u5143\u540D");
        return;
      }
      setSubmitting(true);
      try {
        await import_axios2.default.post(`${API_URL}/services/import/systemd`, {
          unit_name: selected?.unit_name || manualUnit.trim(),
          name: name.trim() || void 0,
          deploy_path: selected?.deploy_path || void 0,
          start_command: selected?.start_command || void 0,
          language: selected?.language || void 0,
          version: "imported",
          ...serverId ? { server_id: serverId } : {}
        });
        alert("systemctl \u670D\u52A1\u63A5\u7BA1\u6210\u529F\uFF01");
        onImported();
      } catch (err) {
        alert(`\u63A5\u7BA1\u5931\u8D25: ${err.response?.data?.detail || err.message}`);
      } finally {
        setSubmitting(false);
      }
    };
    const filtered = units.filter((u) => {
      const q = search.toLowerCase();
      if (!q) return true;
      return u.unit_name.toLowerCase().includes(q) || (u.description || "").toLowerCase().includes(q) || (u.deploy_path || "").toLowerCase().includes(q);
    });
    return /* @__PURE__ */ import_react7.default.createElement("div", null, /* @__PURE__ */ import_react7.default.createElement("p", { style: { fontSize: "0.9rem", marginBottom: "1rem" } }, "\u9009\u62E9\u672C\u673A\u5DF2\u6709\u7684 systemctl \u670D\u52A1\u8FDB\u884C\u63A5\u7BA1\u3002\u9762\u677F\u5C06\u4F7F\u7528\u8BE5 unit \u505A\u542F\u505C\uFF0C", /* @__PURE__ */ import_react7.default.createElement("strong", null, "\u4E0D\u4F1A\u4FEE\u6539"), " unit \u6587\u4EF6\u5185\u5BB9\u3002"), /* @__PURE__ */ import_react7.default.createElement("div", { style: { display: "flex", gap: 8, marginBottom: "0.75rem" } }, /* @__PURE__ */ import_react7.default.createElement("div", { style: { position: "relative", flex: 1 } }, /* @__PURE__ */ import_react7.default.createElement(Search, { size: 16, style: { position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)", color: "var(--sp-text-muted)" } }), /* @__PURE__ */ import_react7.default.createElement("input", { className: "form-control", style: { paddingLeft: "2.25rem" }, placeholder: "\u641C\u7D22\u5355\u5143\u540D / \u63CF\u8FF0 / \u8DEF\u5F84", value: search, onChange: (e) => setSearch(e.target.value) })), /* @__PURE__ */ import_react7.default.createElement("button", { className: "btn btn-outline", onClick: loadUnits }, /* @__PURE__ */ import_react7.default.createElement(RefreshCw, { size: 14 }))), /* @__PURE__ */ import_react7.default.createElement("div", { style: { display: "flex", gap: 8, marginBottom: "1rem" } }, /* @__PURE__ */ import_react7.default.createElement("input", { className: "form-control", placeholder: "\u624B\u52A8\u8F93\u5165 systemctl \u5355\u5143\u540D\uFF0C\u5982 nginx \u6216 my-app.service", value: manualUnit, onChange: (e) => setManualUnit(e.target.value) }), /* @__PURE__ */ import_react7.default.createElement("button", { className: "btn btn-outline", onClick: probeManual }, "\u89E3\u6790")), /* @__PURE__ */ import_react7.default.createElement("div", { style: { maxHeight: 240, overflowY: "auto", marginBottom: "1rem", display: "flex", flexDirection: "column", gap: 6 } }, loading ? /* @__PURE__ */ import_react7.default.createElement("p", null, "\u52A0\u8F7D systemctl \u5355\u5143\u5217\u8868\u4E2D...") : filtered.length === 0 ? /* @__PURE__ */ import_react7.default.createElement("p", { style: { color: "var(--sp-text-muted)", fontSize: "0.875rem" } }, "\u672A\u5217\u51FA\u5355\u5143\u3002\u53EF\u624B\u52A8\u8F93\u5165\u5355\u5143\u540D\u89E3\u6790\uFF0C\u6216\u786E\u8BA4\u9762\u677F\u4EE5 root \u8FD0\u884C\u4E8E Linux\u3002") : filtered.map((u) => /* @__PURE__ */ import_react7.default.createElement(
      "button",
      {
        key: u.unit_name,
        type: "button",
        onClick: () => selectUnit(u),
        style: {
          textAlign: "left",
          padding: "0.65rem 0.75rem",
          borderRadius: 8,
          border: selected?.unit_name === u.unit_name ? "1px solid rgba(13, 148, 136,0.5)" : "1px solid transparent",
          background: selected?.unit_name === u.unit_name ? "rgba(13, 148, 136,0.15)" : "var(--sp-sidebar-bg)",
          color: "var(--sp-text-primary)",
          cursor: "pointer"
        }
      },
      /* @__PURE__ */ import_react7.default.createElement("div", { style: { display: "flex", justifyContent: "space-between", gap: 8 } }, /* @__PURE__ */ import_react7.default.createElement("strong", null, u.unit_name, ".service"), /* @__PURE__ */ import_react7.default.createElement("span", { className: `badge badge-${u.status === "running" ? "success" : "warning"}`, style: { fontSize: "0.65rem" } }, u.status === "running" ? "\u8FD0\u884C\u4E2D" : u.status || u.unit_file_state)),
      /* @__PURE__ */ import_react7.default.createElement("div", { style: { fontSize: "0.75rem", color: "var(--sp-text-muted)" } }, u.description),
      u.deploy_path && /* @__PURE__ */ import_react7.default.createElement("div", { style: { fontSize: "0.75rem", wordBreak: "break-all" } }, "\u76EE\u5F55: ", u.deploy_path)
    ))), selected && /* @__PURE__ */ import_react7.default.createElement("div", { style: { padding: "1rem", background: "rgba(13, 148, 136,0.08)", borderRadius: 8, marginBottom: "1rem", fontSize: "0.875rem" } }, /* @__PURE__ */ import_react7.default.createElement("p", null, /* @__PURE__ */ import_react7.default.createElement("strong", null, "\u5355\u5143:"), " ", selected.unit_name, ".service"), /* @__PURE__ */ import_react7.default.createElement("p", null, /* @__PURE__ */ import_react7.default.createElement("strong", null, "\u5DE5\u4F5C\u76EE\u5F55:"), " ", selected.deploy_path || "\uFF08\u672A\u8BBE\u7F6E WorkingDirectory\uFF09"), /* @__PURE__ */ import_react7.default.createElement("p", null, /* @__PURE__ */ import_react7.default.createElement("strong", null, "ExecStart:"), " ", selected.start_command || "\u2014"), /* @__PURE__ */ import_react7.default.createElement("p", null, /* @__PURE__ */ import_react7.default.createElement("strong", null, "\u72B6\u6001:"), " ", selected.status, " ", selected.pid ? `(PID ${selected.pid})` : "")), /* @__PURE__ */ import_react7.default.createElement("div", { className: "form-group", style: { marginBottom: "1rem" } }, /* @__PURE__ */ import_react7.default.createElement("label", { className: "form-label" }, "\u9762\u677F\u663E\u793A\u540D\u79F0"), /* @__PURE__ */ import_react7.default.createElement("input", { className: "form-control", value: name, onChange: (e) => setName(e.target.value), placeholder: "\u9ED8\u8BA4\u4E0E\u5355\u5143\u540D\u76F8\u540C" })), /* @__PURE__ */ import_react7.default.createElement("button", { className: "btn btn-primary", style: { width: "100%", padding: "0.75rem" }, onClick: handleSubmit, disabled: submitting }, submitting ? "\u63D0\u4EA4\u4E2D..." : "\u786E\u8BA4\u63A5\u7BA1\u8BE5 systemctl \u670D\u52A1"));
  }
  function ScanTakeover({ serverId: initialServerId, onImported, onRefreshed }) {
    const [step, setStep] = (0, import_react7.useState)(0);
    const [servers, setServers] = (0, import_react7.useState)([]);
    const [hostKind, setHostKind] = (0, import_react7.useState)(initialServerId ? "server" : "manual");
    const [serverId, setServerId] = (0, import_react7.useState)(initialServerId ? String(initialServerId) : "");
    const [conn, setConn] = (0, import_react7.useState)({ host: "", ssh_port: 22, username: "root", auth_type: "password", password: "", private_key: "" });
    const [scanTypes, setScanTypes] = (0, import_react7.useState)(["systemd", "process", "ports", "dirs"]);
    const [scanning, setScanning] = (0, import_react7.useState)(false);
    const [result, setResult] = (0, import_react7.useState)(null);
    const [error, setError] = (0, import_react7.useState)("");
    const [selected, setSelected] = (0, import_react7.useState)({});
    const [enableAutostart, setEnableAutostart] = (0, import_react7.useState)(false);
    const [takingOver, setTakingOver] = (0, import_react7.useState)(false);
    const [doneMsg, setDoneMsg] = (0, import_react7.useState)("");
    const [showManual, setShowManual] = (0, import_react7.useState)(false);
    const [manualForm, setManualForm] = (0, import_react7.useState)({ name: "", command: "", port: "", deploy_path: "" });
    const [manualSubmitting, setManualSubmitting] = (0, import_react7.useState)(false);
    (0, import_react7.useEffect)(() => {
      import_axios2.default.get(`${API_URL}/servers`).then((r) => setServers(r.data || [])).catch(() => {
      });
    }, []);
    const STEPS = ["\u9009\u62E9\u6258\u7BA1\u4E3B\u673A", "\u9009\u62E9\u626B\u63CF\u7C7B\u578B", "\u53D1\u73B0\u670D\u52A1\u5E76\u63A5\u7BA1"];
    const toggleType = (t) => {
      setScanTypes((prev) => prev.includes(t) ? prev.filter((x) => x !== t) : [...prev, t]);
    };
    const handleScan = async () => {
      if (hostKind === "server" && !serverId) {
        setError("\u8BF7\u9009\u62E9\u4E00\u53F0\u6258\u7BA1\u4E3B\u673A\uFF0C\u6216\u5728\u300C\u624B\u52A8\u8F93\u5165\u300D\u4E2D\u586B\u5199\u4E3B\u673A\u4FE1\u606F");
        return;
      }
      if (hostKind === "manual" && !conn.host.trim()) {
        setError("\u8BF7\u586B\u5199\u76EE\u6807\u4E3B\u673A IP / \u57DF\u540D");
        return;
      }
      if (scanTypes.length === 0) {
        setError("\u8BF7\u81F3\u5C11\u9009\u62E9\u4E00\u79CD\u626B\u63CF\u7C7B\u578B");
        return;
      }
      setError("");
      setScanning(true);
      setResult(null);
      setDoneMsg("");
      setSelected({});
      try {
        const payload = hostKind === "server" ? { server_id: Number(serverId), scan_types: scanTypes } : {
          host: conn.host.trim(),
          ssh_port: Number(conn.ssh_port) || 22,
          username: conn.username.trim() || "root",
          auth_type: conn.auth_type,
          password: conn.auth_type === "password" ? conn.password : "",
          private_key: conn.auth_type === "key" ? conn.private_key : "",
          scan_types: scanTypes
        };
        const res = await import_axios2.default.post(`${API_URL}/services/scan-host`, payload);
        setResult(res.data);
        setStep(2);
      } catch (err) {
        setError(`\u626B\u63CF\u5931\u8D25: ${err.response?.data?.detail || err.message}`);
      } finally {
        setScanning(false);
      }
    };
    const allItems = result ? [
      ...(result.discovered?.systemd || []).map((it) => ({ ...it, key: `systemd:${it.name}` })),
      ...(result.discovered?.docker || []).map((it) => ({ ...it, key: `docker:${it.id || it.name}` })),
      ...(result.discovered?.process || []).map((it) => ({ ...it, key: `process:${it.pid}:${it.name}` })),
      ...(result.discovered?.dirs || []).map((it) => ({ ...it, key: `dirs:${it.source}:${it.name}` }))
    ] : [];
    const toggleItem = (it) => {
      setSelected((prev) => {
        const next = { ...prev };
        if (next[it.key]) delete next[it.key];
        else next[it.key] = it;
        return next;
      });
    };
    const handleTakeOver = async () => {
      const items = Object.values(selected);
      if (items.length === 0) {
        setError("\u8BF7\u52FE\u9009\u8981\u63A5\u7BA1\u7684\u670D\u52A1");
        return;
      }
      setTakingOver(true);
      setError("");
      let ok = 0;
      let fail = 0;
      let manualCount = 0;
      const failures = [];
      const sid = hostKind === "server" && serverId ? Number(serverId) : null;
      for (const it of items) {
        try {
          if (it.type === "systemd") {
            const r = await import_axios2.default.post(`${API_URL}/services/import/systemd`, {
              unit_name: it.name,
              name: it.name,
              server_id: sid || void 0
            });
            if (enableAutostart && r.data?.id) {
              try {
                await import_axios2.default.post(`${API_URL}/services/${r.data.id}/autostart`);
              } catch (_e) {
              }
            }
            ok++;
          } else if (it.type === "docker") {
            await import_axios2.default.post(`${API_URL}/services/import/docker`, {
              container_id: it.id,
              name: it.name,
              server_id: sid || void 0
            });
            ok++;
          } else {
            await import_axios2.default.post(`${API_URL}/services/import/manual`, {
              name: it.name,
              command: it.command || void 0,
              port: it.port || void 0,
              server_id: sid || void 0
            });
            manualCount++;
            ok++;
          }
        } catch (e) {
          console.error("\u63A5\u7BA1\u5931\u8D25", it, e);
          const detail = e.response?.data?.detail || e.message || "\u672A\u77E5\u9519\u8BEF";
          failures.push(`${it.name}: ${detail}`);
          fail++;
        }
      }
      setTakingOver(false);
      let msg = `\u63A5\u7BA1\u5B8C\u6210\uFF1A\u6210\u529F ${ok} \u4E2A`;
      if (fail > 0) msg += `\uFF0C\u5931\u8D25 ${fail} \u4E2A`;
      if (manualCount > 0) msg += `\uFF08\u5176\u4E2D ${manualCount} \u4E2A\u4E3A\u624B\u52A8\u63A5\u7BA1\uFF0C\u672A\u7ED1\u5B9A systemd\uFF09`;
      if (failures.length > 0) {
        msg += `\u3002\u5931\u8D25\u8BE6\u60C5\uFF1A${failures.join("\uFF1B")}`;
      }
      setDoneMsg(msg);
      if (ok > 0 && typeof onRefreshed === "function") onRefreshed();
    };
    const typeMeta = {
      systemd: { label: "systemctl \u5355\u5143", icon: /* @__PURE__ */ import_react7.default.createElement(Server, { size: 15 }), color: "var(--sp-primary)" },
      docker: { label: "Docker \u5BB9\u5668", icon: /* @__PURE__ */ import_react7.default.createElement(Box, { size: 15 }), color: "var(--sp-success)" },
      process: { label: "\u8FD0\u884C\u8FDB\u7A0B", icon: /* @__PURE__ */ import_react7.default.createElement(Cpu, { size: 15 }), color: "var(--sp-warning)" },
      initd: { label: "init.d \u811A\u672C", icon: /* @__PURE__ */ import_react7.default.createElement(FileText, { size: 15 }), color: "var(--sp-warning)" },
      "dir-unit": { label: "systemd \u76EE\u5F55\u5355\u5143", icon: /* @__PURE__ */ import_react7.default.createElement(Server, { size: 15 }), color: "var(--sp-primary)" },
      opt: { label: "opt \u76EE\u5F55", icon: /* @__PURE__ */ import_react7.default.createElement(FolderOpen, { size: 15 }), color: "var(--sp-text-muted)" },
      dirs: { label: "\u670D\u52A1\u76EE\u5F55", icon: /* @__PURE__ */ import_react7.default.createElement(FolderOpen, { size: 15 }), color: "var(--sp-text-muted)" },
      ports: { label: "\u76D1\u542C\u7AEF\u53E3", icon: /* @__PURE__ */ import_react7.default.createElement(Network, { size: 15 }), color: "var(--sp-info)" }
    };
    const confMeta = {
      high: { label: "\u9AD8", color: "var(--sp-success)", bg: "var(--sp-success-light)" },
      medium: { label: "\u4E2D", color: "var(--sp-warning)", bg: "var(--sp-warning-light)" },
      low: { label: "\u4F4E", color: "var(--sp-text-muted)", bg: "var(--sp-sidebar-bg)" }
    };
    return /* @__PURE__ */ import_react7.default.createElement("div", null, /* @__PURE__ */ import_react7.default.createElement("p", { style: { fontSize: "0.9rem", marginBottom: "1rem" } }, "\u53EA\u8BFB\u626B\u63CF\u76EE\u6807\u4E3B\u673A\u4E0A\u7684\u670D\u52A1\uFF08systemctl \u5355\u5143 / Docker / \u8FD0\u884C\u8FDB\u7A0B / \u76D1\u542C\u7AEF\u53E3 / \u5E38\u89C1\u670D\u52A1\u76EE\u5F55\uFF09\uFF0C \u6BCF\u6761\u7ED3\u679C\u6807\u6CE8\u300C\u6765\u6E90 / \u7F6E\u4FE1\u5EA6\u300D\uFF0C\u4E0D\u786E\u5B9A\u7684\u4E5F\u4E00\u5E76\u5217\u51FA\u4F9B\u60A8\u52FE\u9009\uFF1B\u4E5F\u53EF\u4F7F\u7528\u4E0B\u65B9\u300C\u624B\u52A8\u6DFB\u52A0\u300D\u76F4\u63A5\u7EB3\u7BA1\u3002"), /* @__PURE__ */ import_react7.default.createElement(StepBar, { steps: STEPS, current: step, onStepClick: (i) => i < step && setStep(i) }), step === 0 && /* @__PURE__ */ import_react7.default.createElement("div", { style: { display: "flex", flexDirection: "column", gap: "1rem" } }, /* @__PURE__ */ import_react7.default.createElement("div", { style: { display: "flex", gap: "0.5rem" } }, /* @__PURE__ */ import_react7.default.createElement(
      "button",
      {
        className: `btn ${hostKind === "server" ? "btn-primary" : "btn-outline"}`,
        onClick: () => setHostKind("server"),
        style: { display: "inline-flex", alignItems: "center", gap: 6 }
      },
      /* @__PURE__ */ import_react7.default.createElement(Server, { size: 16 }),
      " \u5DF2\u767B\u8BB0\u670D\u52A1\u5668"
    ), /* @__PURE__ */ import_react7.default.createElement(
      "button",
      {
        className: `btn ${hostKind === "manual" ? "btn-primary" : "btn-outline"}`,
        onClick: () => setHostKind("manual"),
        style: { display: "inline-flex", alignItems: "center", gap: 6 }
      },
      /* @__PURE__ */ import_react7.default.createElement(Network, { size: 16 }),
      " \u624B\u52A8\u8F93\u5165\u4E3B\u673A"
    )), hostKind === "server" ? /* @__PURE__ */ import_react7.default.createElement("div", { className: "form-group" }, /* @__PURE__ */ import_react7.default.createElement("label", { className: "form-label" }, "\u6258\u7BA1\u4E3B\u673A"), /* @__PURE__ */ import_react7.default.createElement(
      "select",
      {
        className: "form-control",
        value: serverId,
        onChange: (e) => setServerId(e.target.value)
      },
      /* @__PURE__ */ import_react7.default.createElement("option", { value: "" }, "\u2014 \u8BF7\u9009\u62E9 \u2014"),
      servers.map((s) => /* @__PURE__ */ import_react7.default.createElement("option", { key: s.id, value: s.id }, s.name, " (", s.host, ")"))
    ), /* @__PURE__ */ import_react7.default.createElement("p", { style: { fontSize: "0.78rem", color: "var(--sp-text-muted)", margin: "0.4rem 0 0" } }, "\u9009\u62E9\u540E\u5C06\u4EE5\u8BE5\u670D\u52A1\u5668\u51ED\u636E\u53D1\u8D77\u53EA\u8BFB\u626B\u63CF\uFF1B\u672C\u673A\u8BF7\u5207\u6362\u5230\u300C\u624B\u52A8\u8F93\u5165\u300D\u5E76\u7559\u7A7A IP\u3002")) : /* @__PURE__ */ import_react7.default.createElement("div", { style: { display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.75rem" } }, /* @__PURE__ */ import_react7.default.createElement("div", { className: "form-group" }, /* @__PURE__ */ import_react7.default.createElement("label", { className: "form-label" }, "\u4E3B\u673A IP / \u57DF\u540D\uFF08\u7559\u7A7A=\u672C\u673A\uFF09"), /* @__PURE__ */ import_react7.default.createElement(
      "input",
      {
        className: "form-control",
        placeholder: "192.168.1.10",
        value: conn.host,
        onChange: (e) => setConn({ ...conn, host: e.target.value })
      }
    )), /* @__PURE__ */ import_react7.default.createElement("div", { className: "form-group" }, /* @__PURE__ */ import_react7.default.createElement("label", { className: "form-label" }, "SSH \u7AEF\u53E3"), /* @__PURE__ */ import_react7.default.createElement(
      "input",
      {
        className: "form-control",
        type: "number",
        value: conn.ssh_port,
        onChange: (e) => setConn({ ...conn, ssh_port: e.target.value })
      }
    )), /* @__PURE__ */ import_react7.default.createElement("div", { className: "form-group" }, /* @__PURE__ */ import_react7.default.createElement("label", { className: "form-label" }, "SSH \u8D26\u53F7"), /* @__PURE__ */ import_react7.default.createElement(
      "input",
      {
        className: "form-control",
        value: conn.username,
        onChange: (e) => setConn({ ...conn, username: e.target.value })
      }
    )), /* @__PURE__ */ import_react7.default.createElement("div", { className: "form-group" }, /* @__PURE__ */ import_react7.default.createElement("label", { className: "form-label" }, "\u8BA4\u8BC1\u65B9\u5F0F"), /* @__PURE__ */ import_react7.default.createElement(
      "select",
      {
        className: "form-control",
        value: conn.auth_type,
        onChange: (e) => setConn({ ...conn, auth_type: e.target.value })
      },
      /* @__PURE__ */ import_react7.default.createElement("option", { value: "password" }, "\u5BC6\u7801"),
      /* @__PURE__ */ import_react7.default.createElement("option", { value: "key" }, "\u79C1\u94A5")
    )), conn.auth_type === "password" ? /* @__PURE__ */ import_react7.default.createElement("div", { className: "form-group", style: { gridColumn: "1 / -1" } }, /* @__PURE__ */ import_react7.default.createElement("label", { className: "form-label" }, "\u5BC6\u7801"), /* @__PURE__ */ import_react7.default.createElement(
      "input",
      {
        className: "form-control",
        type: "password",
        value: conn.password,
        onChange: (e) => setConn({ ...conn, password: e.target.value })
      }
    )) : /* @__PURE__ */ import_react7.default.createElement("div", { className: "form-group", style: { gridColumn: "1 / -1" } }, /* @__PURE__ */ import_react7.default.createElement("label", { className: "form-label" }, "\u79C1\u94A5\u5185\u5BB9"), /* @__PURE__ */ import_react7.default.createElement(
      "textarea",
      {
        className: "form-control",
        rows: 3,
        style: { fontFamily: "monospace", fontSize: "0.8rem" },
        value: conn.private_key,
        onChange: (e) => setConn({ ...conn, private_key: e.target.value })
      }
    ))), error && /* @__PURE__ */ import_react7.default.createElement("p", { style: { color: "var(--sp-error)", fontSize: "0.85rem", margin: 0 } }, error), /* @__PURE__ */ import_react7.default.createElement("div", { style: { display: "flex", justifyContent: "flex-end", gap: "0.75rem" } }, /* @__PURE__ */ import_react7.default.createElement("button", { className: "btn btn-primary", onClick: () => setStep(1) }, "\u4E0B\u4E00\u6B65"))), step === 1 && /* @__PURE__ */ import_react7.default.createElement("div", { style: { display: "flex", flexDirection: "column", gap: "1rem" } }, /* @__PURE__ */ import_react7.default.createElement("p", { style: { fontSize: "0.9rem", margin: 0 } }, "\u9009\u62E9\u8981\u626B\u63CF\u7684\u670D\u52A1\u7C7B\u578B\uFF08\u53EF\u591A\u9009\uFF09\uFF1A"), /* @__PURE__ */ import_react7.default.createElement("div", { style: { display: "flex", flexDirection: "column", gap: "0.6rem" } }, [
      { t: "systemd", label: "systemctl \u5355\u5143", desc: "\u901A\u8FC7 systemctl \u5217\u51FA\u7684\u670D\u52A1\u5355\u5143\uFF08\u542B\u672A\u8FD0\u884C\uFF09" },
      { t: "process", label: "\u8FD0\u884C\u8FDB\u7A0B", desc: "\u901A\u8FC7 ps \u5217\u51FA\u7684\u8FD0\u884C\u8FDB\u7A0B\uFF0C\u53EF\u624B\u52A8\u63A5\u7BA1" },
      { t: "ports", label: "\u76D1\u542C\u7AEF\u53E3", desc: "\u901A\u8FC7 ss/netstat -tunlp \u626B\u63CF\u76D1\u542C\u7AEF\u53E3\uFF08\u542B UDP\uFF09\u5E76\u8BC6\u522B\u670D\u52A1" },
      { t: "dirs", label: "\u5E38\u89C1\u670D\u52A1\u76EE\u5F55", desc: "\u626B\u63CF /etc/init.d\u3001/opt\u3001/usr/lib/systemd/system \u7B49\u76EE\u5F55\u53D1\u73B0\u7684\u9057\u7559\u670D\u52A1\uFF08\u542B\u4E0D\u786E\u5B9A\u5019\u9009\uFF09" }
    ].map((opt) => /* @__PURE__ */ import_react7.default.createElement("label", { key: opt.t, style: {
      display: "flex",
      alignItems: "center",
      gap: "0.75rem",
      cursor: "pointer",
      padding: "0.75rem 1rem",
      borderRadius: 8,
      border: scanTypes.includes(opt.t) ? "1px solid var(--sp-primary)" : "1px solid var(--sp-border-base)",
      background: scanTypes.includes(opt.t) ? "var(--sp-primary-light)" : "transparent"
    } }, /* @__PURE__ */ import_react7.default.createElement("input", { type: "checkbox", checked: scanTypes.includes(opt.t), onChange: () => toggleType(opt.t) }), /* @__PURE__ */ import_react7.default.createElement("div", null, /* @__PURE__ */ import_react7.default.createElement("div", { style: { fontWeight: 600, fontSize: "0.9rem" } }, opt.label), /* @__PURE__ */ import_react7.default.createElement("div", { style: { fontSize: "0.78rem", color: "var(--sp-text-muted)" } }, opt.desc))))), error && /* @__PURE__ */ import_react7.default.createElement("p", { style: { color: "var(--sp-error)", fontSize: "0.85rem", margin: 0 } }, error), /* @__PURE__ */ import_react7.default.createElement("div", { style: { display: "flex", justifyContent: "space-between", gap: "0.75rem" } }, /* @__PURE__ */ import_react7.default.createElement("button", { className: "btn btn-outline", onClick: () => setStep(0) }, "\u4E0A\u4E00\u6B65"), /* @__PURE__ */ import_react7.default.createElement("button", { className: "btn btn-primary", onClick: handleScan, disabled: scanning }, scanning ? "\u626B\u63CF\u4E2D..." : "\u5F00\u59CB\u626B\u63CF"))), step === 2 && /* @__PURE__ */ import_react7.default.createElement("div", { style: { display: "flex", flexDirection: "column", gap: "1rem" } }, result && !result.reachable && /* @__PURE__ */ import_react7.default.createElement("div", { style: {
      padding: "0.75rem 1rem",
      borderRadius: 8,
      fontSize: "0.85rem",
      color: "var(--sp-error)",
      background: "var(--sp-error-light)",
      border: "1px solid var(--sp-error)"
    } }, "\u26A0\uFE0F ", result.message || "\u65E0\u6CD5\u8FDE\u63A5\u76EE\u6807\u4E3B\u673A"), result && result.reachable && allItems.length === 0 && /* @__PURE__ */ import_react7.default.createElement("div", { style: { textAlign: "center", padding: "2rem", color: "var(--sp-text-muted)" } }, /* @__PURE__ */ import_react7.default.createElement(Search, { size: 32, style: { opacity: 0.5, marginBottom: "0.5rem" } }), /* @__PURE__ */ import_react7.default.createElement("p", null, "\u672A\u53D1\u73B0\u4EFB\u4F55\u670D\u52A1\u3002\u53EF\u8C03\u6574\u626B\u63CF\u7C7B\u578B\u540E\u91CD\u65B0\u626B\u63CF\u3002")), result && result.reachable && allItems.length > 0 && /* @__PURE__ */ import_react7.default.createElement("div", { style: { display: "flex", flexDirection: "column", gap: "0.5rem", maxHeight: 360, overflowY: "auto" } }, allItems.map((it) => {
      const meta = typeMeta[it.type] || typeMeta.process;
      const isManual = it.type !== "systemd" && it.type !== "docker";
      const checked = !!selected[it.key];
      const cm = confMeta[it.confidence] || confMeta.low;
      return /* @__PURE__ */ import_react7.default.createElement("label", { key: it.key, style: {
        display: "flex",
        alignItems: "center",
        gap: "0.75rem",
        cursor: "pointer",
        padding: "0.65rem 0.85rem",
        borderRadius: 8,
        border: checked ? "1px solid var(--sp-primary)" : "1px solid var(--sp-border-base)",
        background: checked ? "var(--sp-primary-light)" : "var(--sp-sidebar-bg)"
      } }, /* @__PURE__ */ import_react7.default.createElement("input", { type: "checkbox", checked, onChange: () => toggleItem(it) }), /* @__PURE__ */ import_react7.default.createElement("span", { style: { color: meta.color, display: "inline-flex", alignItems: "center", gap: 4 } }, meta.icon), /* @__PURE__ */ import_react7.default.createElement("div", { style: { flex: 1, minWidth: 0 } }, /* @__PURE__ */ import_react7.default.createElement("div", { style: { fontWeight: 600, fontSize: "0.9rem", display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" } }, it.name, /* @__PURE__ */ import_react7.default.createElement("span", { className: "badge badge-default", style: { fontSize: "0.65rem" } }, meta.label), it.source && /* @__PURE__ */ import_react7.default.createElement("span", { className: "badge badge-default", style: { fontSize: "0.65rem", opacity: 0.85 } }, "\u6765\u6E90: ", it.source), it.confidence && /* @__PURE__ */ import_react7.default.createElement("span", { className: "badge", style: { fontSize: "0.65rem", color: cm.color, background: cm.bg, border: `1px solid ${cm.color}` } }, "\u7F6E\u4FE1\u5EA6: ", cm.label)), /* @__PURE__ */ import_react7.default.createElement("div", { style: { fontSize: "0.75rem", color: "var(--sp-text-muted)", wordBreak: "break-all" } }, it.status, it.pid ? ` \xB7 PID ${it.pid}` : "", it.command ? ` \xB7 ${it.command}` : "")), isManual && /* @__PURE__ */ import_react7.default.createElement("span", { style: { fontSize: "0.7rem", color: "var(--sp-text-muted)" } }, "\u624B\u52A8\u63A5\u7BA1"));
    })), result && result.reachable && allItems.some((it) => it.type === "systemd") && /* @__PURE__ */ import_react7.default.createElement("label", { style: { display: "flex", alignItems: "center", gap: 8, fontSize: "0.85rem", color: "var(--sp-text-muted)" } }, /* @__PURE__ */ import_react7.default.createElement("input", { type: "checkbox", checked: enableAutostart, onChange: (e) => setEnableAutostart(e.target.checked) }), "\u63A5\u7BA1\u540E\u4E3A\u5176\u914D\u7F6E systemctl \u5F00\u673A\u81EA\u542F\uFF08systemctl enable\uFF09"), /* @__PURE__ */ import_react7.default.createElement("div", { style: { borderTop: "1px dashed var(--sp-border-base)", paddingTop: "0.75rem" } }, /* @__PURE__ */ import_react7.default.createElement(
      "button",
      {
        type: "button",
        className: "btn btn-outline",
        style: { fontSize: "0.8rem", padding: "0.35rem 0.7rem" },
        onClick: () => setShowManual((v) => !v)
      },
      showManual ? "\u6536\u8D77\u624B\u52A8\u6DFB\u52A0" : "\uFF0B \u624B\u52A8\u6DFB\u52A0\u670D\u52A1"
    ), showManual && /* @__PURE__ */ import_react7.default.createElement("div", { style: { display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.6rem", marginTop: "0.75rem" } }, /* @__PURE__ */ import_react7.default.createElement("div", { className: "form-group" }, /* @__PURE__ */ import_react7.default.createElement("label", { className: "form-label" }, "\u670D\u52A1\u540D\uFF08\u5FC5\u586B\uFF09"), /* @__PURE__ */ import_react7.default.createElement(
      "input",
      {
        className: "form-control",
        value: manualForm.name,
        placeholder: "\u5982 my-agent",
        onChange: (e) => setManualForm({ ...manualForm, name: e.target.value })
      }
    )), /* @__PURE__ */ import_react7.default.createElement("div", { className: "form-group" }, /* @__PURE__ */ import_react7.default.createElement("label", { className: "form-label" }, "\u76D1\u542C\u7AEF\u53E3\uFF08\u53EF\u9009\uFF09"), /* @__PURE__ */ import_react7.default.createElement(
      "input",
      {
        className: "form-control",
        type: "number",
        value: manualForm.port,
        placeholder: "\u5982 8080",
        onChange: (e) => setManualForm({ ...manualForm, port: e.target.value })
      }
    )), /* @__PURE__ */ import_react7.default.createElement("div", { className: "form-group", style: { gridColumn: "1 / -1" } }, /* @__PURE__ */ import_react7.default.createElement("label", { className: "form-label" }, "\u542F\u52A8\u547D\u4EE4\uFF08\u53EF\u9009\uFF09"), /* @__PURE__ */ import_react7.default.createElement(
      "input",
      {
        className: "form-control",
        value: manualForm.command,
        placeholder: "\u5982 /usr/local/bin/my-agent --port 8080",
        onChange: (e) => setManualForm({ ...manualForm, command: e.target.value })
      }
    )), /* @__PURE__ */ import_react7.default.createElement("div", { className: "form-group", style: { gridColumn: "1 / -1" } }, /* @__PURE__ */ import_react7.default.createElement("label", { className: "form-label" }, "\u90E8\u7F72\u76EE\u5F55\uFF08\u53EF\u9009\uFF09"), /* @__PURE__ */ import_react7.default.createElement(
      "input",
      {
        className: "form-control",
        value: manualForm.deploy_path,
        placeholder: "\u5982 /opt/services/my-agent",
        onChange: (e) => setManualForm({ ...manualForm, deploy_path: e.target.value })
      }
    )), /* @__PURE__ */ import_react7.default.createElement("div", { style: { gridColumn: "1 / -1", display: "flex", justifyContent: "flex-end", gap: "0.5rem" } }, /* @__PURE__ */ import_react7.default.createElement(
      "button",
      {
        type: "button",
        className: "btn btn-primary",
        disabled: manualSubmitting || !manualForm.name.trim(),
        onClick: async () => {
          if (!manualForm.name.trim()) return;
          setManualSubmitting(true);
          try {
            const sid = hostKind === "server" && serverId ? Number(serverId) : null;
            await import_axios2.default.post(`${API_URL}/services/import/manual`, {
              name: manualForm.name.trim(),
              command: manualForm.command.trim() || void 0,
              port: manualForm.port ? Number(manualForm.port) : void 0,
              deploy_path: manualForm.deploy_path.trim() || void 0,
              server_id: sid || void 0
            });
            setManualForm({ name: "", command: "", port: "", deploy_path: "" });
            setDoneMsg(`\u5DF2\u624B\u52A8\u6DFB\u52A0\u670D\u52A1\u300C${manualForm.name.trim()}\u300D`);
            if (typeof onRefreshed === "function") onRefreshed();
          } catch (e) {
            setError(`\u624B\u52A8\u6DFB\u52A0\u5931\u8D25: ${e.response?.data?.detail || e.message}`);
          } finally {
            setManualSubmitting(false);
          }
        }
      },
      manualSubmitting ? "\u6DFB\u52A0\u4E2D..." : "\u6DFB\u52A0"
    )), /* @__PURE__ */ import_react7.default.createElement("div", { style: { gridColumn: "1 / -1", fontSize: "0.72rem", color: "var(--sp-text-muted)" } }, "\u624B\u52A8\u6DFB\u52A0\u4E0D\u4F1A\u6821\u9A8C systemd / \u90E8\u7F72\u811A\u672C\uFF0C\u4EC5\u628A\u60A8\u63D0\u4F9B\u7684\u4FE1\u606F\u767B\u8BB0\u8FDB\u9762\u677F\uFF0C\u4FBF\u4E8E\u7EDF\u4E00\u67E5\u770B\u4E0E\u542F\u505C\u3002"))), doneMsg && /* @__PURE__ */ import_react7.default.createElement("div", { style: {
      padding: "0.75rem 1rem",
      borderRadius: 8,
      fontSize: "0.85rem",
      color: "var(--sp-success)",
      background: "var(--sp-success-light)",
      border: "1px solid var(--sp-success)"
    } }, doneMsg), error && /* @__PURE__ */ import_react7.default.createElement("p", { style: { color: "var(--sp-error)", fontSize: "0.85rem", margin: 0 } }, error), /* @__PURE__ */ import_react7.default.createElement("div", { style: { display: "flex", justifyContent: "space-between", gap: "0.75rem" } }, /* @__PURE__ */ import_react7.default.createElement("button", { className: "btn btn-outline", onClick: () => setStep(1), disabled: scanning || takingOver }, "\u4E0A\u4E00\u6B65"), /* @__PURE__ */ import_react7.default.createElement("div", { style: { display: "flex", gap: "0.75rem" } }, result && !result.reachable && /* @__PURE__ */ import_react7.default.createElement("button", { className: "btn btn-primary", onClick: handleScan, disabled: scanning }, "\u91CD\u65B0\u626B\u63CF"), /* @__PURE__ */ import_react7.default.createElement("button", { className: "btn btn-primary", onClick: handleTakeOver, disabled: takingOver || Object.keys(selected).length === 0 }, takingOver ? "\u63A5\u7BA1\u4E2D..." : `\u63A5\u7BA1\u9009\u4E2D (${Object.keys(selected).length})`)))));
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

lucide-react/dist/esm/icons/book-open.mjs:
  (**
   * @license lucide-react v1.24.0 - ISC
   *
   * This source code is licensed under the ISC license.
   * See the LICENSE file in the root directory of this source tree.
   *)

lucide-react/dist/esm/icons/bot.mjs:
  (**
   * @license lucide-react v1.24.0 - ISC
   *
   * This source code is licensed under the ISC license.
   * See the LICENSE file in the root directory of this source tree.
   *)

lucide-react/dist/esm/icons/box.mjs:
  (**
   * @license lucide-react v1.24.0 - ISC
   *
   * This source code is licensed under the ISC license.
   * See the LICENSE file in the root directory of this source tree.
   *)

lucide-react/dist/esm/icons/chart-column.mjs:
  (**
   * @license lucide-react v1.24.0 - ISC
   *
   * This source code is licensed under the ISC license.
   * See the LICENSE file in the root directory of this source tree.
   *)

lucide-react/dist/esm/icons/chevron-down.mjs:
  (**
   * @license lucide-react v1.24.0 - ISC
   *
   * This source code is licensed under the ISC license.
   * See the LICENSE file in the root directory of this source tree.
   *)

lucide-react/dist/esm/icons/chevron-up.mjs:
  (**
   * @license lucide-react v1.24.0 - ISC
   *
   * This source code is licensed under the ISC license.
   * See the LICENSE file in the root directory of this source tree.
   *)

lucide-react/dist/esm/icons/circle-arrow-up.mjs:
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

lucide-react/dist/esm/icons/circle-x.mjs:
  (**
   * @license lucide-react v1.24.0 - ISC
   *
   * This source code is licensed under the ISC license.
   * See the LICENSE file in the root directory of this source tree.
   *)

lucide-react/dist/esm/icons/circle.mjs:
  (**
   * @license lucide-react v1.24.0 - ISC
   *
   * This source code is licensed under the ISC license.
   * See the LICENSE file in the root directory of this source tree.
   *)

lucide-react/dist/esm/icons/cpu.mjs:
  (**
   * @license lucide-react v1.24.0 - ISC
   *
   * This source code is licensed under the ISC license.
   * See the LICENSE file in the root directory of this source tree.
   *)

lucide-react/dist/esm/icons/file-text.mjs:
  (**
   * @license lucide-react v1.24.0 - ISC
   *
   * This source code is licensed under the ISC license.
   * See the LICENSE file in the root directory of this source tree.
   *)

lucide-react/dist/esm/icons/folder-open.mjs:
  (**
   * @license lucide-react v1.24.0 - ISC
   *
   * This source code is licensed under the ISC license.
   * See the LICENSE file in the root directory of this source tree.
   *)

lucide-react/dist/esm/icons/link-2.mjs:
  (**
   * @license lucide-react v1.24.0 - ISC
   *
   * This source code is licensed under the ISC license.
   * See the LICENSE file in the root directory of this source tree.
   *)

lucide-react/dist/esm/icons/message-square.mjs:
  (**
   * @license lucide-react v1.24.0 - ISC
   *
   * This source code is licensed under the ISC license.
   * See the LICENSE file in the root directory of this source tree.
   *)

lucide-react/dist/esm/icons/network.mjs:
  (**
   * @license lucide-react v1.24.0 - ISC
   *
   * This source code is licensed under the ISC license.
   * See the LICENSE file in the root directory of this source tree.
   *)

lucide-react/dist/esm/icons/package.mjs:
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

lucide-react/dist/esm/icons/power.mjs:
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

lucide-react/dist/esm/icons/search.mjs:
  (**
   * @license lucide-react v1.24.0 - ISC
   *
   * This source code is licensed under the ISC license.
   * See the LICENSE file in the root directory of this source tree.
   *)

lucide-react/dist/esm/icons/send.mjs:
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

lucide-react/dist/esm/icons/wifi-off.mjs:
  (**
   * @license lucide-react v1.24.0 - ISC
   *
   * This source code is licensed under the ISC license.
   * See the LICENSE file in the root directory of this source tree.
   *)

lucide-react/dist/esm/icons/wifi.mjs:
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

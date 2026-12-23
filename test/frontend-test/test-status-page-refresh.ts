import { describe, test } from "node:test";
import assert from "node:assert";
import { readFileSync } from "node:fs";
import { parse } from "@vue/compiler-sfc";
import dayjs from "dayjs";
import duration from "dayjs/plugin/duration";

/**
 * Run the script of StatusPage.vue with its browser-only imports stubbed, and mount it on a plain object
 * @returns The mounted page, an unmount function and a counter of heartbeat requests
 */
function mountStatusPage() {
    const source = readFileSync(new URL("../../src/pages/StatusPage.vue", import.meta.url), "utf8");
    const script = parse(source).descriptor.script?.content ?? "";
    const body = script.replace(/^import\s[^;]*;.*$/gm, "").replace(/^export default /m, "return ");

    let requests = 0;
    const imports = {
        axios: {
            get: async () => {
                requests++;
                return { data: { heartbeatList: {}, uptimeList: {} } };
            },
        },
        dayjs,
        duration,
        Favico: class {
            badge() {}
        },
        useToast: () => ({}),
        applyHeartbeatSnapshot: () => {},
        PublicGroupList: {},
        ImageCropUpload: {},
        Confirm: {},
        PrismEditor: {},
        MaintenanceTime: {},
        Tag: {},
        VueMultiselect: {},
        IncidentHistory: {},
        IncidentManageModal: {},
        IncidentEditForm: {},
        AnalyticsConsentBanner: {},
    };
    const component = new Function(...Object.keys(imports), body)(...Object.values(imports));

    const page = {
        ...component.data(),
        ...component.methods,
        $root: {},
        $route: { params: { slug: "default" }, query: {} },
        $t: (key: string) => key,
        getData: async () => ({
            data: { config: { autoRefreshInterval: 5 }, maintenanceList: [], publicGroupList: [] },
        }),
        loadIncidentHistory: () => {},
    };
    component.mounted.call(page);

    return {
        page,
        unmount: () => component.beforeUnmount?.call(page),
        requestCount: () => requests,
    };
}

/**
 * Let pending promise callbacks run
 * @returns Promise resolved once they have run
 */
function flushPromises() {
    return new Promise((resolve) => setImmediate(resolve));
}

describe("StatusPage auto-refresh", () => {
    test("stops polling and the countdown after unmount", async (t) => {
        t.mock.timers.enable({ apis: ["setInterval"] });

        const { page, unmount, requestCount } = mountStatusPage();
        await flushPromises();
        assert.strictEqual(requestCount(), 1);

        t.mock.timers.tick(5000);
        await flushPromises();
        assert.strictEqual(requestCount(), 2);

        unmount();
        page.updateCountdownText = null;
        t.mock.timers.tick(60000);
        assert.strictEqual(requestCount(), 2);
        assert.strictEqual(page.updateCountdownText, null);
    });

    test("ignores responses that arrive after unmount", async (t) => {
        t.mock.timers.enable({ apis: ["setInterval"] });

        const { page, unmount, requestCount } = mountStatusPage();
        unmount();
        await flushPromises();

        t.mock.timers.tick(60000);
        assert.strictEqual(requestCount(), 1);
        assert.strictEqual(page.$root.heartbeatList, undefined);
    });
});

import { useEffect, useRef, useState } from "react";
import { useModuleState } from "../../../hooks/useModuleState";
import { nfImportService } from "../services/nfImport.service";

const UI_BATCH_SIZE = 25;

export default function useNfImport() {
    const [state, setField] = useModuleState("nf-import", {
        root: "",
        rows: [],
        folders: [],
        selected: null
    });

    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const [progress, setProgress] = useState(null);

    const alive = useRef(true);
    const running = useRef(false);
    const cancel = useRef(false);

    useEffect(() => {
        alive.current = true;

        nfImportService.root().then((value) => {
            if (alive.current && !state.root) {
                setField("root", value);
            }
        }).catch((err) => {
            if (alive.current) setError(err.message);
        });

        return () => {
            alive.current = false;
            cancel.current = true;
        };
    }, []);

    async function execute(action) {
        if (running.current) return;

        running.current = true;
        cancel.current = false;
        setBusy(true);
        setError("");

        try {
            await action();
        } catch (err) {
            if (alive.current) setError(err.message);
        } finally {
            running.current = false;

            if (alive.current) setBusy(false);
        }
    }

    return {
        root: state.root,
        rows: state.rows,
        folders: state.folders,
        selected: state.selected,
        setSelected: (value) => setField("selected", value),
        busy,
        error,
        progress,
        stop: () => {
            cancel.current = true;
        },
        open: () => execute(async () => {
            const item = await nfImportService.open();

            if (item && alive.current) {
                setField("selected", item);
            }
        }),
        chooseRoot: () => execute(async () => {
            const value = await nfImportService.chooseRoot();

            if (value && alive.current) {
                setField("root", value);
                setField("rows", []);
                setField("folders", []);
                setField("selected", null);
                setProgress(null);
            }
        }),
        scan: () => execute(async () => {
            setField("rows", []);
            setField("folders", []);
            setField("selected", null);
            setProgress({ done: 0, total: 0, state: "Listando pastas..." });

            const result = await nfImportService.scan();

            if (!alive.current) return;

            setField("root", result.root);
            setField("folders", result.folders);

            const collected = [];
            const total = result.rows.length;

            for (const entry of result.rows) {
                if (cancel.current || !alive.current) break;

                collected.push(await nfImportService.read(entry));

                if (!alive.current) return;

                if (collected.length % UI_BATCH_SIZE === 0) {
                    setField("rows", [...collected]);
                    setProgress({
                        done: collected.length,
                        total,
                        state: "Analisando XMLs"
                    });
                }
            }

            if (alive.current) {
                setField("rows", [...collected]);
                setProgress({
                    done: collected.length,
                    total,
                    state: cancel.current ? "Interrompido" : "Concluído"
                });
            }
        })
    };
}

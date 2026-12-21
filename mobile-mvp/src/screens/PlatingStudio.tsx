import { useEffect, useRef, useState } from "react";
import { Download, Share2, Sparkles } from "lucide-react";
import { drawPostcard, glazes, garnishes, moods } from "../domain/postcard";
import type { Plating, Update } from "../domain/hearth";

export default function PlatingStudio({
  title,
  ingredients,
  settings,
  update,
}: {
  title: string;
  ingredients: string[];
  settings: Plating;
  update: Update;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [date] = useState(() => new Date());
  const [file, setFile] = useState<File>();
  const [error, setError] = useState(false);
  useEffect(() => {
    let live = true;
    setFile(undefined);
    setError(false);
    try {
      const canvas = ref.current!;
      if (drawPostcard(canvas, title, ingredients, settings, date)) {
        canvas.toBlob((blob) => {
          if (!live) return;
          if (blob)
            setFile(new File([blob], "hearthline.png", { type: "image/png" }));
          else setError(true);
        }, "image/png");
      } else setError(true);
    } catch {
      setError(true);
    }
    return () => {
      live = false;
    };
  }, [date, title, ingredients, settings]);
  async function send(share: boolean) {
    if (!file) return;
    const payload = { files: [file], title };
    try {
      if (share && navigator.share && navigator.canShare?.(payload)) {
        await navigator.share(payload);
        return;
      }
    } catch (e) {
      if (e instanceof Error && e.name === "AbortError") return;
    }
    const a = document.createElement("a");
    const url = URL.createObjectURL(file);
    a.href = url;
    a.download = file.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
  return (
    <details className="studio" open>
      <summary>
        <Sparkles size={18} />
        Plating Studio
      </summary>
      <canvas className="postcard" aria-label={title + " postcard"} ref={ref}>
        HEARTHLINE · {title}
      </canvas>
      {(
        [
          ["glaze", "Plate glaze", glazes],
          ["garnish", "Garnish stamp", garnishes],
          ["mood", "Mood tag", moods],
        ] as const
      ).map(([key, label, options]) => (
        <label key={key}>
          {label}
          <select
            value={settings[key]}
            onChange={(e) =>
              update({
                plating: { ...settings, [key]: Number(e.target.value) },
              })
            }
          >
            {options.map((option, i) => (
              <option key={option} value={i}>
                {option}
              </option>
            ))}
          </select>
        </label>
      ))}
      {error ? (
        <p>Preview unavailable on this device.</p>
      ) : (
        <div className="pair">
          <button className="cta" disabled={!file} onClick={() => send(true)}>
            <Share2 size={16} />
            Share
          </button>
          <button
            className="secondary"
            aria-label="Download postcard"
            disabled={!file}
            onClick={() => send(false)}
          >
            <Download size={16} />
            PNG
          </button>
        </div>
      )}
    </details>
  );
}

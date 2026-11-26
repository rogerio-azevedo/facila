import { Instrument_Serif } from "next/font/google";

/** Serifada itálica usada só como acento editorial nas headlines da landing. */
export const instrumentSerif = Instrument_Serif({
  variable: "--font-instrument-serif",
  subsets: ["latin"],
  weight: "400",
  style: ["normal", "italic"],
  display: "swap",
});

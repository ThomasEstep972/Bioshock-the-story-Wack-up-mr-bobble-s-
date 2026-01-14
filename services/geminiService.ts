
import { GoogleGenAI, Type } from "@google/genai";

const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });

export const generateAudioDiary = async (location: string): Promise<{ title: string; speaker: string; content: string }> => {
  try {
    const response = await ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: `Generate a BioShock-style audio diary transcript found in ${location}. 
      The speaker should be a citizen of an underwater Art Deco city. 
      Theme: Dystopian, desperate, or philosophical. 
      Format: JSON with fields 'title', 'speaker', 'content'.`,
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING },
            speaker: { type: Type.STRING },
            content: { type: Type.STRING }
          },
          required: ["title", "speaker", "content"]
        }
      }
    });

    const text = response.text || '{}';
    return JSON.parse(text);
  } catch (error) {
    console.error("Lore generation failed", error);
    return {
      title: "Static Transmission",
      speaker: "Unknown",
      content: "The recording is too damaged to play. Only the sound of leaking pipes remains."
    };
  }
};

export const generateSpeech = async (text: string): Promise<string | undefined> => {
  try {
    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash-preview-tts",
      contents: [{ parts: [{ text: `Speak this audio diary transcript with a gravitas, vintage radio, and slightly desperate tone: ${text}` }] }],
      config: {
        responseModalities: ["AUDIO"],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName: "Kore" },
          },
        },
      },
    });

    return response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
  } catch (error) {
    console.error("Speech synthesis failed", error);
    return undefined;
  }
};

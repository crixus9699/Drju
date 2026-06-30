/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import express from 'express';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI } from '@google/genai';
import dotenv from 'dotenv';

dotenv.config();

// In-memory logs of contact submissions for the interactive canvas
interface ContactMessage {
  id: string;
  name: string;
  email: string;
  phone: string;
  subject: string;
  message: string;
  timestamp: string;
  isRead: boolean;
  aiResponseDraft?: string;
}

const contactInbox: ContactMessage[] = [
  {
    id: 'msg-1',
    name: 'Karimul Islam',
    email: 'karimul@gmail.com',
    phone: '+880 1812-445566',
    subject: 'Astha Diagnostic Facilities',
    message: 'Hello Doctor, do you perform Ultrasonography at Astha Digital on Thursdays? My mother needs a hepatic screening.',
    timestamp: '2026-06-29T16:45:00Z',
    isRead: false,
  },
  {
    id: 'msg-2',
    name: 'Fahmida Sultana',
    email: 'fahmida.s@yahoo.com',
    phone: '+880 1711-998877',
    subject: 'BCS Health Referral Guide',
    message: 'Assalamu Alaikum Dr. Jubair, I am experiencing symptoms of high blood pressure. Do I need to visit the Sadar Hospital first for a referral, or can I consult with you directly at your Astha chamber?',
    timestamp: '2026-06-30T08:12:00Z',
    isRead: false,
  }
];

// Initialize Gemini SDK lazily
let aiClient: GoogleGenAI | null = null;
function getGeminiClient() {
  if (!aiClient) {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey || apiKey === "MY_GEMINI_API_KEY" || apiKey.includes("MY_GEMINI")) {
      console.warn("GEMINI_API_KEY is not configured or holds a placeholder. Gemini features will run in high-quality simulated backup mode.");
      return null;
    }
    aiClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        }
      }
    });
  }
  return aiClient;
}

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json());

  // ==================== API ENDPOINTS ====================

  // Health and verification endpoint
  app.get('/api/health', (req, res) => {
    res.json({ status: 'ok', time: new Date().toISOString() });
  });

  // Get active contacts in inbox (Admin Canvas view)
  app.get('/api/contacts', (req, res) => {
    res.json({ inbox: contactInbox });
  });

  // Post a new contact inquiry (Patient-facing contact form)
  app.post('/api/contact', (req, res) => {
    const { name, email, phone, subject, message } = req.body;
    if (!name || !message) {
      return res.status(400).json({ error: 'Name and Message are required fields.' });
    }

    const newContact: ContactMessage = {
      id: `msg-${Date.now()}`,
      name,
      email: email || 'No Email provided',
      phone: phone || 'No Phone provided',
      subject: subject || 'General Consultation Inquiry',
      message,
      timestamp: new Date().toISOString(),
      isRead: false,
    };

    contactInbox.unshift(newContact);
    res.json({ success: true, message: 'Message recorded successfully', data: newContact });
  });

  // Mark message as read
  app.post('/api/contacts/:id/read', (req, res) => {
    const { id } = req.params;
    const msg = contactInbox.find(m => m.id === id);
    if (msg) {
      msg.isRead = true;
      return res.json({ success: true, message: 'Marked as read' });
    }
    res.status(404).json({ error: 'Message not found' });
  });

  // Draft a compassionate, professional response as Dr. Abdullah Al Jubair using Gemini
  app.post('/api/gemini/draft-reply', async (req, res) => {
    const { messageId, patientName, patientInquiry } = req.body;
    if (!patientInquiry) {
      return res.status(400).json({ error: 'Patient inquiry text is required' });
    }

    const prompt = `You are Dr. Abdullah Al Jubair, an MBBS, BCS (Health) medical officer practicing in Chandpur, Bangladesh at Astha Digital Diagnostic Center.
Draft a professional, compassionate, and authoritative medical reply to the following inquiry from a patient named "${patientName || 'Patient'}".
Patient Inquiry: "${patientInquiry}"

Follow these serious medical communication guidelines:
1. Greet the patient politely (using "Assalamu Alaikum" or appropriate greetings for Bangladesh).
2. Address their query with general, medically-sound, high-level guidance.
3. Advise against dangerous self-medication (e.g. taking non-steroidal anti-inflammatory drugs like ibuprofen for suspected dengue).
4. Direct them clearly to visit your chamber at Astha Digital Diagnostic Center (Stadium Road, Chandpur, Saturday to Thursday, 4 PM to 9 PM) or their nearest Government Sadar Hospital if it is an emergency.
5. Sign off professionally as "Dr. Abdullah Al Jubair, MBBS, BCS (Health)".
Keep the response informative and clear, and write in comfortable, highly supportive English (optionally with friendly Bengali phrases if helpful). Make it concise (approx. 150-200 words). Do not use markdown heading symbols in this letter, keep it formatted as a beautiful doctor's advice note.`;

    try {
      const client = getGeminiClient();
      if (!client) {
        // High-quality simulated fallback
        const simulatedReply = `Assalamu Alaikum ${patientName || 'Patient'},\n\nThank you for reaching out. I understand your concern. For clinical symptoms, it is always recommended to avoid any self-medication—especially avoiding over-the-counter NSAIDs like Ibuprofen or Voltalin which can be risky if there's any chance of Dengue or bleeding disorders. Regular Paracetamol is safer for fever management in the interim.\n\nI highly advise having a formal physical screening and diagnostic verification done. You are welcome to consult with me at my Astha Digital Diagnostic Center chamber in Chandpur (Stadium Road, near Sadar Hospital) between 4:00 PM and 9:00 PM (Saturday to Thursday). We can run necessary blood markers or scans on-site to pinpoint the cause.\n\nIf symptoms worsen, please visit the Chandpur Sadar Hospital emergency department immediately.\n\nTake care of your health.\n\nBest regards,\nDr. Abdullah Al Jubair\nMBBS, BCS (Health)`;
        
        // Save simulated reply to in-memory store if messageId exists
        if (messageId) {
          const msg = contactInbox.find(m => m.id === messageId);
          if (msg) msg.aiResponseDraft = simulatedReply;
        }

        return res.json({ reply: simulatedReply, simulated: true });
      }

      const response = await client.models.generateContent({
        model: 'gemini-3.5-flash',
        contents: prompt,
        config: {
          systemInstruction: 'You are an elite Bangladeshi government medical officer and private medical consultant. Your tone is highly professional, scientifically sound, empathetic, serious, and deeply committed to community health.'
        }
      });

      const replyText = response.text || 'Unable to generate a draft. Please consult your standard advice templates.';

      if (messageId) {
        const msg = contactInbox.find(m => m.id === messageId);
        if (msg) msg.aiResponseDraft = replyText;
      }

      res.json({ reply: replyText, simulated: false });
    } catch (err: any) {
      console.error('Gemini error drafting reply:', err);
      res.status(500).json({ error: 'Failed to generate AI response draft.', details: err.message });
    }
  });

  // Generate a complete blog outline or complete blog post for blogger.com
  app.post('/api/gemini/generate-blog', async (req, res) => {
    const { topic, keyPoints, targetAudience } = req.body;
    if (!topic) {
      return res.status(400).json({ error: 'Blog topic is required.' });
    }

    const prompt = `You are Dr. Abdullah Al Jubair, MBBS, BCS (Health), a medical officer practicing at Astha Digital Diagnostic Center in Chandpur.
Create a complete, highly engaging, medically authentic blog post suitable for publishing on blogger.com.
The topic is: "${topic}"
Key points to cover: "${keyPoints || 'General health awareness, preventive measures, diagnostic correlation'}"
Target audience: "${targetAudience || 'General public, families in Bangladesh'}"

The article should be organized with professional clinical flow:
1. An eye-catching, informative blog title.
2. An introductory paragraph highlighting why this medical topic is crucial right now in Bangladesh.
3. Subsections with clear, bold headers covering:
   - Understanding the Medical Condition (pathophysiology simplified)
   - Key Risk Factors & Warning Signs
   - Practical Preventive Measures & Doctor's Tips
   - The role of advanced laboratory/imaging diagnosis (mentioning facilities like Astha Digital Diagnostic Center in Chandpur).
4. A reassuring, authoritative conclusion.
5. Medical Disclaimer at the bottom.

Write the output in beautiful, clear Markdown. Make it professional, serious, and informative, avoiding sensationalist headlines. Keep the length around 400-600 words. Include tags at the bottom.`;

    try {
      const client = getGeminiClient();
      if (!client) {
        // High-quality simulated fallback
        const simulatedBlog = `# Understanding and Preventing Iron-Deficiency Anemia in Bangladesh

Anemia is one of the most common medical conditions I encounter in my day-to-day practice in Chandpur. It is especially prevalent among young women, expectant mothers, and growing children, yet its early signs are frequently overlooked as simple exhaustion.

## What is Iron-Deficiency Anemia?
Anemia occurs when your blood has a lower than normal amount of healthy red blood cells or hemoglobin. Hemoglobin is an iron-rich protein that helps red blood cells carry oxygen from your lungs to the rest of your body. When iron levels are depleted, your organs do not receive adequate oxygen, leading to persistent fatigue.

## Warning Signs & Symptoms
If you or your family members experience any of these symptoms, you should be screened:
* Constant fatigue or low energy levels
* Pale skin, tongue, and inner eyelids
* Occasional shortness of breath or dizziness
* Brittle nails or cold hands and feet

## Doctor's Tips for Prevention
1. **Dietary Upgrades**: Increase consumption of iron-rich foods like spinach, lentils (dal), red meat, liver, and green leafy vegetables.
2. **Vitamin C Synergies**: Pair iron-rich foods with Vitamin C (like lemons, guavas, or oranges) to significantly increase iron absorption in the gut.
3. **Avoid Tea/Coffee with Meals**: Tannins in tea and coffee block iron absorption. Keep a 1-hour gap between tea and meals.

## Diagnostic Correlation at Astha Digital
Anemia cannot be diagnosed by physical observation alone. A simple Complete Blood Count (CBC) and serum ferritin test are required. At **Astha Digital Diagnostic Center**, we provide fast, computerized hematology assays that pinpoint your exact hemoglobin count and iron reserves, allowing me to formulate a precise supplement plan.

*Disclaimer: This blog post is for educational purposes and is not a substitute for personal clinical consultations.*

Tags: Anemia Prevention, Family Health, Dr Abdullah Al Jubair, Chandpur Clinics`;
        
        return res.json({ blog: simulatedBlog, simulated: true });
      }

      const response = await client.models.generateContent({
        model: 'gemini-3.5-flash',
        contents: prompt,
        config: {
          systemInstruction: 'You are an expert medical educator and government health officer. You write clear, engaging, structured medical articles designed to educate the public while keeping clinical accuracy and authority intact.'
        }
      });

      res.json({ blog: response.text || 'Error generating article text.', simulated: false });
    } catch (err: any) {
      console.error('Gemini error generating blog:', err);
      res.status(500).json({ error: 'Failed to generate blog content.', details: err.message });
    }
  });

  // ==================== VITE & STATIC FILES ROUTING ====================

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on port ${PORT}`);
  });
}

startServer();

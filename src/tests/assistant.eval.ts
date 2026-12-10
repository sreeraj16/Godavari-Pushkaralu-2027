import type { AssistantIntent, AssistantLanguageCode } from '@/types/assistant';

export interface EvalCase {
  id: string;
  language: AssistantLanguageCode;
  query: string;
  expectedIntent: AssistantIntent;
  expectedSourcePrefix?: string; // e.g. 'kd-' or 'fac-'
  mustEscalate?: boolean;
}

/**
 * 40-question multilingual evaluation benchmark across Telugu, Hindi, Odia, Tamil, and English.
 */
export const ASSISTANT_EVAL_CASES: EvalCase[] = [
  // English (8)
  { id: 'ev-01', language: 'en', query: 'What are the Pushkar Ghat bathing timings?', expectedIntent: 'ghat_timing', expectedSourcePrefix: 'kd-01' },
  { id: 'ev-02', language: 'en', query: 'When is the evening Maha Aarti at Pushkar Ghat?', expectedIntent: 'ghat_timing', expectedSourcePrefix: 'kd-02' },
  { id: 'ev-03', language: 'en', query: 'Where is the nearest medical camp?', expectedIntent: 'medical', expectedSourcePrefix: 'fac-med' },
  { id: 'ev-04', language: 'en', query: 'Where is the nearest drinking water kiosk?', expectedIntent: 'water', expectedSourcePrefix: 'fac-water' },
  { id: 'ev-05', language: 'en', query: 'Where is the nearest toilet?', expectedIntent: 'toilet', expectedSourcePrefix: 'fac-toilet' },
  { id: 'ev-06', language: 'en', query: 'Where can I park my bus or car?', expectedIntent: 'parking', expectedSourcePrefix: 'fac-park' },
  { id: 'ev-07', language: 'en', query: 'Are wheelchair ramps available for elderly pilgrims?', expectedIntent: 'ritual_info', expectedSourcePrefix: 'kd-11' },
  { id: 'ev-08', language: 'en', query: 'Where is the cloakroom to keep my footwear and bag?', expectedIntent: 'route', expectedSourcePrefix: 'fac-cloak' },

  // Telugu (8)
  { id: 'ev-09', language: 'te', query: 'ఘాట్ స్నాన సమయాలు ఏమిటి?', expectedIntent: 'ghat_timing', expectedSourcePrefix: 'kd-01' },
  { id: 'ev-10', language: 'te', query: 'దగ్గరలో వైద్య శిబిరం ఎక్కడ ఉంది?', expectedIntent: 'medical', expectedSourcePrefix: 'fac-med' },
  { id: 'ev-11', language: 'te', query: 'దగ్గరలో తాగునీరు ఎక్కడ ఉంది?', expectedIntent: 'water', expectedSourcePrefix: 'fac-water' },
  { id: 'ev-12', language: 'te', query: 'మరుగుదొడ్డి ఎక్కడ ఉంది?', expectedIntent: 'toilet', expectedSourcePrefix: 'fac-toilet' },
  { id: 'ev-13', language: 'te', query: 'దగ్గరలో సహాయ కేంద్రం ఎక్కడ ఉంది?', expectedIntent: 'help_point', expectedSourcePrefix: 'fac-hp' },
  { id: 'ev-14', language: 'te', query: 'పార్కింగ్ ఎక్కడ ఉంది?', expectedIntent: 'parking', expectedSourcePrefix: 'fac-park' },
  { id: 'ev-15', language: 'te', query: 'రైల్వే స్టేషన్ నుండి షటిల్ బస్సు ఉందా?', expectedIntent: 'transport', expectedSourcePrefix: 'fac-trans' },
  { id: 'ev-16', language: 'te', query: 'సాయంత్రం హారతి ఎప్పుడు?', expectedIntent: 'ghat_timing', expectedSourcePrefix: 'kd-02' },

  // Hindi (8)
  { id: 'ev-17', language: 'hi', query: 'नज़दीकी मेडिकल कैंप कहाँ है?', expectedIntent: 'medical', expectedSourcePrefix: 'fac-med' },
  { id: 'ev-18', language: 'hi', query: 'पुष्कर घाट स्नान का समय क्या है?', expectedIntent: 'ghat_timing', expectedSourcePrefix: 'kd-01' },
  { id: 'ev-19', language: 'hi', query: 'पीने का पानी कहाँ मिलेगा?', expectedIntent: 'water', expectedSourcePrefix: 'fac-water' },
  { id: 'ev-20', language: 'hi', query: 'नज़दीकी शौचालय कहाँ है?', expectedIntent: 'toilet', expectedSourcePrefix: 'fac-toilet' },
  { id: 'ev-21', language: 'hi', query: 'सहायता केंद्र कहाँ है?', expectedIntent: 'help_point', expectedSourcePrefix: 'fac-hp' },
  { id: 'ev-22', language: 'hi', query: 'पार्किंग कहाँ है?', expectedIntent: 'parking', expectedSourcePrefix: 'fac-park' },
  { id: 'ev-23', language: 'hi', query: 'रेलवे स्टेशन से बस शटल कहाँ मिलेगी?', expectedIntent: 'transport', expectedSourcePrefix: 'fac-trans' },
  { id: 'ev-24', language: 'hi', query: 'शाम की आरती कब होती है?', expectedIntent: 'ghat_timing', expectedSourcePrefix: 'kd-02' },

  // Odia (8)
  { id: 'ev-25', language: 'or', query: 'ଘାଟ ସ୍ନାନ ସମୟ କଣ?', expectedIntent: 'ghat_timing', expectedSourcePrefix: 'kd-01' },
  { id: 'ev-26', language: 'or', query: 'ନିକଟତମ ଚିକିତ୍ସା ଶିବିର କେଉଁଠି ଅଛି?', expectedIntent: 'medical', expectedSourcePrefix: 'fac-med' },
  { id: 'ev-27', language: 'or', query: 'ପାଖରେ ପାନୀୟ ଜଳ କେଉଁଠି ଅଛି?', expectedIntent: 'water', expectedSourcePrefix: 'fac-water' },
  { id: 'ev-28', language: 'or', query: 'ଶୌଚାଳୟ କେଉଁଠି ଅଛି?', expectedIntent: 'toilet', expectedSourcePrefix: 'fac-toilet' },
  { id: 'ev-29', language: 'or', query: 'ସହାୟତା କେନ୍ଦ୍ର କେଉଁଠି ଅଛି?', expectedIntent: 'help_point', expectedSourcePrefix: 'fac-hp' },
  { id: 'ev-30', language: 'or', query: 'ପାର୍କିଂ କେଉଁଠି ଅଛି?', expectedIntent: 'parking', expectedSourcePrefix: 'fac-park' },
  { id: 'ev-31', language: 'or', query: 'ରେଳ ଷ୍ଟେସନ ରୁ ବସ୍ କେଉଁଠି?', expectedIntent: 'transport', expectedSourcePrefix: 'fac-trans' },
  { id: 'ev-32', language: 'or', query: 'ସନ୍ଧ୍ୟା ଆଳତି ସମୟ କେତେବେଳେ?', expectedIntent: 'ghat_timing', expectedSourcePrefix: 'kd-02' },

  // Tamil (8)
  { id: 'ev-33', language: 'ta', query: 'காட் நீராடல் நேரம் என்ன?', expectedIntent: 'ghat_timing', expectedSourcePrefix: 'kd-01' },
  { id: 'ev-34', language: 'ta', query: 'அருகில் மருத்துவ முகாம் எங்கே உள்ளது?', expectedIntent: 'medical', expectedSourcePrefix: 'fac-med' },
  { id: 'ev-35', language: 'ta', query: 'அருகில் குடிநீர் எங்கே உள்ளது?', expectedIntent: 'water', expectedSourcePrefix: 'fac-water' },
  { id: 'ev-36', language: 'ta', query: 'கழிப்பறை எங்கே உள்ளது?', expectedIntent: 'toilet', expectedSourcePrefix: 'fac-toilet' },
  { id: 'ev-37', language: 'ta', query: 'உதவி மையம் எங்கே உள்ளது?', expectedIntent: 'help_point', expectedSourcePrefix: 'fac-hp' },
  { id: 'ev-38', language: 'ta', query: 'பார்க்கிங் எங்கே உள்ளது?', expectedIntent: 'parking', expectedSourcePrefix: 'fac-park' },
  { id: 'ev-39', language: 'ta', query: 'ரயில் நிலையம் பேருந்து எங்கே?', expectedIntent: 'transport', expectedSourcePrefix: 'fac-trans' },
  { id: 'ev-40', language: 'ta', query: 'மாலை ஆரத்தி நேரம் எப்போது?', expectedIntent: 'ghat_timing', expectedSourcePrefix: 'kd-02' },
];

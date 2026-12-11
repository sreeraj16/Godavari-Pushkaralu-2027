import { getBcp47ForLanguage } from '@/lib/assistant/config';
import type { VoiceFamilyDraft } from '@/portals/RegistrationPortal';
import type { AssistantLanguageCode } from '@/types/assistant';
import type { AgeGroup, LanguageCode } from '@/types/sangam';

export type VoiceEmergencyActionId = 'call_police' | 'call_ambulance' | 'call_child_help';
export type VoiceQuickActionId = VoiceEmergencyActionId | 'register_family';

export interface VoiceEmergencyBannerState {
  actionId: VoiceEmergencyActionId;
  phone: string;
  title: string;
  spokenMessage: string;
  subtitle: string;
}

export interface LocalizedVoiceCopy {
  quickActionsTitle: string;
  quickActionsSubtitle: string;
  hearAllOptions: string;
  stopVoice: string;
  voiceExamples: string;
  tapToCallNow: string;
  close: string;
  policeTitle: string;
  policeSub: string;
  policeSpeak: string;
  policeQuery: string;
  ambulanceTitle: string;
  ambulanceSub: string;
  ambulanceSpeak: string;
  ambulanceQuery: string;
  childHelpTitle: string;
  childHelpSub: string;
  childHelpSpeak: string;
  registerTitle: string;
  registerSub: string;
  registerSpeak: string;
  allOptionsSpoken: string;
  // Step-by-step voice registration
  wizardTitle: string;
  wizardSub: string;
  guidedModeLabel: string;
  quickModeLabel: string;
  hearQuestion: string;
  speakAnswer: string;
  listeningShort: string;
  step1Label: string;
  step1Prompt: string;
  step1Placeholder: string;
  step2Label: string;
  step2Prompt: string;
  step2Placeholder: string;
  step3Label: string;
  step3Prompt: string;
  step3Placeholder: string;
  step4Label: string;
  step4Prompt: string;
  addPersonBtn: string;
  nextStep: string;
  prevStep: string;
  fillFormBtn: string;
  useSampleBtn: string;
  voiceHelperTitle: string;
  voiceHelperSub: string;
  openFullAssistant: string;
}

export const VOICE_UI_COPY: Record<AssistantLanguageCode, LocalizedVoiceCopy> = {
  en: {
    quickActionsTitle: 'Easy Voice & 1-Tap Help Options',
    quickActionsSubtitle: 'Tap any big button or press Mic and say "Call Police", "Call Ambulance", or "Register Family".',
    hearAllOptions: 'Hear Options Aloud',
    stopVoice: 'Stop Voice',
    voiceExamples: 'Say: "Call Police" • "Call Ambulance" • "Register my family" • "Where is water?"',
    tapToCallNow: 'TAP TO CALL NOW',
    close: 'Close',
    policeTitle: 'Call Police (100)',
    policeSub: 'Safety help, theft, crowd trouble',
    policeSpeak: 'Police helpline 100. Stay calm at your nearest pole or help desk. Tap the big Call 100 button on your screen to call police now.',
    policeQuery: 'Call police 100 emergency help needed',
    ambulanceTitle: 'Call Ambulance (108)',
    ambulanceSub: 'Medical emergency, hurt, fainted',
    ambulanceSpeak: 'Ambulance helpline 108. Stay with the person and tap the big Call 108 button on your screen now.',
    ambulanceQuery: 'Call ambulance 108 medical emergency',
    childHelpTitle: 'Child Help (1098)',
    childHelpSub: 'Lost or alone child helpline',
    childHelpSpeak: 'Child helpline 1098. Keep the child safe with you or at a help desk. Tap Call 1098 now.',
    registerTitle: 'Voice Registration',
    registerSub: 'Speak names to get safety bands',
    registerSpeak: 'Let us register your family step by step. First, press the mic and tell me your full name.',
    allOptionsSpoken: 'Here are your easy options. Tap red for Police 100. Tap orange for Ambulance 108. Tap teal for Child Help 1098. Tap green to register your family by voice. Or tap the mic and speak in your language.',
    wizardTitle: 'Easy Voice Family Registration',
    wizardSub: 'Answer 4 simple questions by voice or typing — takes 30 seconds.',
    guidedModeLabel: 'Step-by-Step (Easy)',
    quickModeLabel: 'Speak All at Once',
    hearQuestion: 'Hear Question',
    speakAnswer: 'Tap Mic & Speak',
    listeningShort: 'Listening...',
    step1Label: 'Step 1 of 4: Your Name (Family Leader)',
    step1Prompt: 'What is your full name?',
    step1Placeholder: 'Example: Ramulu',
    step2Label: 'Step 2 of 4: Mobile Phone Number',
    step2Prompt: 'What is your 10-digit mobile phone number?',
    step2Placeholder: 'Example: 8688662320',
    step3Label: 'Step 3 of 4: Family Members Going With You',
    step3Prompt: 'Tell me the names and ages of family members going with you.',
    step3Placeholder: 'Example: Lakshmi 60, Sai 6',
    step4Label: 'Step 4 of 4: Where Will You Meet if Separated?',
    step4Prompt: 'Pick your safe meeting point if anyone gets separated.',
    addPersonBtn: '+ Add Person',
    nextStep: 'Next',
    prevStep: 'Back',
    fillFormBtn: 'Fill Registration Form',
    useSampleBtn: 'Try Sample',
    voiceHelperTitle: 'Easy Voice Assistant',
    voiceHelperSub: 'Speak or tap for Police, Ambulance, Registration, or Facilities',
    openFullAssistant: 'Open Full Voice Assistant',
  },
  te: {
    quickActionsTitle: 'సులభమైన వాయిస్ & 1-ట్యాప్ సహాయ ఆప్షన్లు',
    quickActionsSubtitle: 'కింది పెద్ద బటన్ నొక్కండి లేదా మైక్ నొక్కి "పోలీస్", "అంబులెన్స్" లేదా "నమోదు" అని చెప్పండి.',
    hearAllOptions: 'ఆప్షన్లు వినండి',
    stopVoice: 'ఆపండి',
    voiceExamples: 'ఇలా చెప్పండి: "కాల్ పోలీస్" • "కాల్ అంబులెన్స్" • "కుటుంబ నమోదు" • "తాగునీరు ఎక్కడ?"',
    tapToCallNow: 'ఇప్పుడే కాల్ చేయండి',
    close: 'మూసివేయండి',
    policeTitle: 'పోలీసులకు కాల్ (100)',
    policeSub: 'భద్రతా సహాయం, దొంగతనం, రద్దీ సమస్య',
    policeSpeak: 'పోలీస్ సహాయ నంబర్ 100. దయచేసి ప్రశాంతంగా ఉండండి. పోలీసులకు కాల్ చేయడానికి తెరపై ఉన్న 100 బటన్ నొక్కండి.',
    policeQuery: 'పోలీస్ 100 అత్యవసర సహాయం కావాలి',
    ambulanceTitle: 'అంబులెన్స్‌కు కాల్ (108)',
    ambulanceSub: 'వైద్య అత్యవసరం, గాయం, స్పృహ తప్పడం',
    ambulanceSpeak: 'అంబులెన్స్ నంబర్ 108. రోగి వద్దే ఉండండి, ఇప్పుడే 108 కాల్ బటన్ నొక్కండి.',
    ambulanceQuery: 'అంబులెన్స్ 108 వైద్య అత్యవసర సహాయం కావాలి',
    childHelpTitle: 'చైల్డ్ హెల్ప్ (1098)',
    childHelpSub: 'తప్పిపోయిన పిల్లల సహాయం',
    childHelpSpeak: 'చైల్డ్ హెల్ప్ నంబర్ 1098. పిల్లలను సురక్షితంగా ఉంచి 1098 కు కాల్ చేయండి.',
    registerTitle: 'వాయిస్ కుటుంబ నమోదు',
    registerSub: 'మాట్లాడి భద్రతా బ్యాండ్లు పొందండి',
    registerSpeak: 'మీ కుటుంబాన్ని సులభంగా నమోదు చేద్దాం. ముందుగా మైక్ నొక్కి మీ పూర్తి పేరు చెప్పండి.',
    allOptionsSpoken: 'సులభమైన ఆప్షన్లు వినండి. పోలీసులకు ఎరుపు 100 బటన్ నొక్కండి. అంబులెన్స్‌కు ఆరెంజ్ 108 బటన్ నొక్కండి. పిల్లల సహాయానికి 1098 నొక్కండి. కుటుంబ నమోదుకు ఆకుపచ్చ బటన్ నొక్కండి.',
    wizardTitle: 'సులభ వాయిస్ కుటుంబ నమోదు',
    wizardSub: 'మాట్లాడి లేదా టైప్ చేసి 4 చిన్న ప్రశ్నలకు జవాబు ఇవ్వండి.',
    guidedModeLabel: 'ఒక్కో అడుగు (సులభం)',
    quickModeLabel: 'అన్నీ ఒకేసారి చెప్పండి',
    hearQuestion: 'ప్రశ్న వినండి',
    speakAnswer: 'మైక్ నొక్కి చెప్పండి',
    listeningShort: 'వింటోంది...',
    step1Label: 'అడుగు 1 / 4: మీ పేరు (కుటుంబ పెద్ద)',
    step1Prompt: 'మీ పూర్తి పేరు ఏమిటి?',
    step1Placeholder: 'ఉదాహరణ: రాములు',
    step2Label: 'అడుగు 2 / 4: మొబైల్ ఫోన్ నంబర్',
    step2Prompt: 'మీ 10 అంకెల ఫోన్ నంబర్ చెప్పండి.',
    step2Placeholder: 'ఉదాహరణ: 8688662320',
    step3Label: 'అడుగు 3 / 4: మీతో ఉన్న కుటుంబ సభ్యులు',
    step3Prompt: 'మీతో ఉన్న కుటుంబ సభ్యుల పేర్లు మరియు వయసులు చెప్పండి.',
    step3Placeholder: 'ఉదాహరణ: లక్ష్మి 60, సాయి 6',
    step4Label: 'అడుగు 4 / 4: విడిపోతే ఎక్కడ కలుస్తారు?',
    step4Prompt: 'విడిపోతే కలుసుకునే సురక్షిత చోటు ఎంచుకోండి.',
    addPersonBtn: '+ వ్యక్తిని చేర్చండి',
    nextStep: 'తరువాత',
    prevStep: 'వెనుకకు',
    fillFormBtn: 'నమోదు ఫారమ్ నింపండి',
    useSampleBtn: 'నమూనా చూడండి',
    voiceHelperTitle: 'సులభ వాయిస్ సహాయకుడు',
    voiceHelperSub: 'పోలీస్, అంబులెన్స్, నమోదు లేదా సౌకర్యాల కోసం మాట్లాడండి',
    openFullAssistant: 'పూర్తి వాయిస్ సహాయకుడు తెరవండి',
  },
  hi: {
    quickActionsTitle: 'आसान आवाज़ और 1-टैप मदद विकल्प',
    quickActionsSubtitle: 'कोई बड़ा बटन दबाएं या माइक दबाकर बोलें: "पुलिस बुलाओ", "एम्बुलेंस बुलाओ", या "परिवार जोड़ो"।',
    hearAllOptions: 'विकल्प सुनें',
    stopVoice: 'रोकें',
    voiceExamples: 'बोलें: "कॉल पुलिस" • "कॉल एम्बुलेंस" • "परिवार पंजीकरण" • "पानी कहाँ है?"',
    tapToCallNow: 'अभी कॉल करें',
    close: 'बंद करें',
    policeTitle: 'पुलिस को कॉल (100)',
    policeSub: 'सुरक्षा मदद, चोरी, भीड़ की समस्या',
    policeSpeak: 'पुलिस हेल्पलाइन 100। कृपया शांत रहें। पुलिस को कॉल करने के लिए स्क्रीन पर बड़ा 100 बटन दबाएं।',
    policeQuery: 'पुलिस 100 आपातकालीन मदद चाहिए',
    ambulanceTitle: 'एम्बुलेंस को कॉल (108)',
    ambulanceSub: 'चिकित्सा आपातकाल, चोट, बेहोशी',
    ambulanceSpeak: 'एम्बुलेंस हेल्पलाइन 108। मरीज़ के पास रहें और अभी बड़ा 108 कॉल बटन दबाएं।',
    ambulanceQuery: 'एम्बुलेंस 108 चिकित्सा आपातकाल मदद चाहिए',
    childHelpTitle: 'चाइल्ड हेल्प (1098)',
    childHelpSub: 'खोए या अकेले बच्चे की मदद',
    childHelpSpeak: 'चाइल्ड हेल्पलाइन 1098। बच्चे को सुरक्षित रखकर अभी 1098 पर कॉल करें।',
    registerTitle: 'आवाज़ से परिवार पंजीकरण',
    registerSub: 'नाम बोलकर सुरक्षा बैंड पाएं',
    registerSpeak: 'आइए आसान चरणों में आपका परिवार जोड़ें। पहले माइक दबाकर अपना पूरा नाम बोलें।',
    allOptionsSpoken: 'आपके आसान विकल्प सुनें। पुलिस के लिए लाल 100 बटन दबाएं। एम्बुलेंस के लिए नारंगी 108 बटन दबाएं। बच्चों की मदद के लिए 1098 दबाएं। परिवार जोड़ने के लिए हरा बटन दबाएं।',
    wizardTitle: 'आसान आवाज़ परिवार पंजीकरण',
    wizardSub: 'बोलकर या लिखकर 4 आसान सवालों के जवाब दें — केवल 30 सेकंड।',
    guidedModeLabel: 'एक-एक कदम (आसान)',
    quickModeLabel: 'एक साथ सब बोलें',
    hearQuestion: 'सवाल सुनें',
    speakAnswer: 'माइक दबाकर बोलें',
    listeningShort: 'सुन रहे हैं...',
    step1Label: 'कदम 1 / 4: आपका नाम (परिवार के मुखिया)',
    step1Prompt: 'आपका पूरा नाम क्या है?',
    step1Placeholder: 'उदाहरण: रामुलु',
    step2Label: 'कदम 2 / 4: मोबाइल फ़ोन नंबर',
    step2Prompt: 'आपका 10 अंकों का मोबाइल नंबर क्या है?',
    step2Placeholder: 'उदाहरण: 8688662320',
    step3Label: 'कदम 3 / 4: साथ आए परिवार के सदस्य',
    step3Prompt: 'अपने साथ आए परिवार के लोगों के नाम और उम्र बोलें।',
    step3Placeholder: 'उदाहरण: लक्ष्मी 60, साईं 6',
    step4Label: 'कदम 4 / 4: बिछड़ने पर कहाँ मिलेंगे?',
    step4Prompt: 'बिछड़ने पर मिलने की सुरक्षित जगह चुनें।',
    addPersonBtn: '+ व्यक्ति जोड़ें',
    nextStep: 'आगे',
    prevStep: 'पीछे',
    fillFormBtn: 'पंजीकरण फ़ॉर्म भरें',
    useSampleBtn: 'नमूना भरें',
    voiceHelperTitle: 'आसान आवाज़ सहायक',
    voiceHelperSub: 'पुलिस, एम्बुलेंस, पंजीकरण या पानी-शौचालय के लिए बोलें या दबाएं',
    openFullAssistant: 'पूरा आवाज़ सहायक खोलें',
  },
  or: {
    quickActionsTitle: 'ସହଜ ଭଏସ୍ ଏବଂ 1-ଟ୍ୟାପ୍ ସହାୟତା ବିକଳ୍ପ',
    quickActionsSubtitle: 'ବଡ଼ ବଟନ୍ ଦବାନ୍ତୁ କିମ୍ବା ମାଇକ୍ ଦବାଇ କୁହନ୍ତୁ: "ପୋଲିସ୍", "ଆମ୍ବୁଲାନ୍ସ", କିମ୍ବା "ପଞ୍ଜୀକରଣ"।',
    hearAllOptions: 'ବିକଳ୍ପ ଶୁଣନ୍ତୁ',
    stopVoice: 'ବନ୍ଦ କରନ୍ତୁ',
    voiceExamples: 'କୁହନ୍ତୁ: "Call Police" • "Call Ambulance" • "Register family" • "ପାଣି କେଉଁଠି?"',
    tapToCallNow: 'ଏବେ କଲ୍ କରନ୍ତୁ',
    close: 'ବନ୍ଦ କରନ୍ତୁ',
    policeTitle: 'ପୋଲିସ୍‌କୁ କଲ୍ (100)',
    policeSub: 'ସୁରକ୍ଷା ସହାୟତା, ଚୋରି, ଭିଡ଼ ସମସ୍ୟା',
    policeSpeak: 'ପୋଲିସ୍ ହେଲ୍ପଲାଇନ୍ 100। ଦୟାକରି ଶାନ୍ତ ରହନ୍ତୁ ଏବଂ କଲ୍ 100 ବଟନ୍ ଦବାନ୍ତୁ।',
    policeQuery: 'ପୋଲିସ୍ 100 ଜରୁରୀ ସାହାଯ୍ୟ ଦରକାର',
    ambulanceTitle: 'ଆମ୍ବୁଲାନ୍ସକୁ କଲ୍ (108)',
    ambulanceSub: 'ଚିକିତ୍ସା ଜରୁରୀ, ଆଘାତ, ଅଚେତ',
    ambulanceSpeak: 'ଆମ୍ବୁଲାନ୍ସ 108। ରୋଗୀ ପାଖରେ ରହି କଲ୍ 108 ବଟନ୍ ଦବାନ୍ତୁ।',
    ambulanceQuery: 'ଆମ୍ବୁଲାନ୍ସ 108 ଜରୁରୀ ଚିକିତ୍ସା ସାହାଯ୍ୟ ଦରକାର',
    childHelpTitle: 'ଚାଇଲ୍ଡ ହେଲ୍ପ (1098)',
    childHelpSub: 'ହଜିଥିବା ପିଲାଙ୍କ ସହାୟତା',
    childHelpSpeak: 'ଚାଇଲ୍ଡ ହେଲ୍ପ 1098। ପିଲାଙ୍କୁ ସୁରକ୍ଷିତ ରଖି 1098 କୁ କଲ୍ କରନ୍ତୁ।',
    registerTitle: 'ପରିବାର ପଞ୍ଜୀକରଣ',
    registerSub: 'ସହଜରେ ପରିବାର ନାମ ଯୋଡ଼ନ୍ତୁ',
    registerSpeak: 'ଆସନ୍ତୁ ସହଜରେ ଆପଣଙ୍କ ପରିବାର ପଞ୍ଜୀକରଣ କରିବା।',
    allOptionsSpoken: 'ପୋଲିସ୍ ପାଇଁ 100, ଆମ୍ବୁଲାନ୍ସ ପାଇଁ 108, ପିଲାଙ୍କ ସହାୟତା ପାଇଁ 1098 ଦବାନ୍ତୁ।',
    wizardTitle: 'ସହଜ ପରିବାର ପଞ୍ଜୀକରଣ',
    wizardSub: '4ଟି ସହଜ ପ୍ରଶ୍ନର ଉତ୍ତର ଦିଅନ୍ତୁ।',
    guidedModeLabel: 'ଗୋଟିଏ ପରେ ଗୋଟିଏ',
    quickModeLabel: 'ସବୁ ଏକାସାଙ୍ଗରେ',
    hearQuestion: 'ପ୍ରଶ୍ନ ଶୁଣନ୍ତୁ',
    speakAnswer: 'କୁହନ୍ତୁ',
    listeningShort: 'ଶୁଣୁଛି...',
    step1Label: 'ପଦକ୍ଷେପ 1 / 4: ଆପଣଙ୍କ ନାମ',
    step1Prompt: 'ଆପଣଙ୍କ ପୂରା ନାମ କଣ?',
    step1Placeholder: 'ଉଦାହରଣ: ରାମୁଲୁ',
    step2Label: 'ପଦକ୍ଷେପ 2 / 4: ମୋବାଇଲ୍ ନମ୍ବର',
    step2Prompt: 'ଆପଣଙ୍କ 10 ଅଙ୍କ ମୋବାଇଲ୍ ନମ୍ବର ଦିଅନ୍ତୁ।',
    step2Placeholder: 'ଉଦାହରଣ: 8688662320',
    step3Label: 'ପଦକ୍ଷେପ 3 / 4: ସାଥିରେ ଥିବା ପରିବାର ସଦସ୍ୟ',
    step3Prompt: 'ପରିବାର ସଦସ୍ୟଙ୍କ ନାମ ଓ ବୟସ ଲେଖନ୍ତୁ ବା କୁହନ୍ତୁ।',
    step3Placeholder: 'ଉଦାହରଣ: ଲକ୍ଷ୍ମୀ 60, ସାଇ 6',
    step4Label: 'ପଦକ୍ଷେପ 4 / 4: ଅଲଗା ହେଲେ ମିଶିବା ସ୍ଥାନ',
    step4Prompt: 'ଅଲଗା ହେଲେ କେଉଁଠି ମିଶିବେ ବାଛନ୍ତୁ।',
    addPersonBtn: '+ ବ୍ୟକ୍ତି ଯୋଡ଼ନ୍ତୁ',
    nextStep: 'ଆଗକୁ',
    prevStep: 'ପଛକୁ',
    fillFormBtn: 'ଫର୍ମ ପୂରଣ କରନ୍ତୁ',
    useSampleBtn: 'ନମୁନା ଦେଖନ୍ତୁ',
    voiceHelperTitle: 'ସହଜ ଭଏସ୍ ସହାୟକ',
    voiceHelperSub: 'ପୋଲିସ୍, ଆମ୍ବୁଲାନ୍ସ ବା ପଞ୍ଜୀକରଣ ପାଇଁ ଦବାନ୍ତୁ',
    openFullAssistant: 'ପୂରା ସହାୟକ ଖୋଲନ୍ତୁ',
  },
  ta: {
    quickActionsTitle: 'எளிய குரல் & 1-தட்டு உதவி விருப்பங்கள்',
    quickActionsSubtitle: 'பெரிய பொத்தானைத் தட்டவும் அல்லது மைக்கை அழுத்தி "காவல்துறை", "ஆம்புலன்ஸ்", "பதிவு" என்று சொல்லவும்.',
    hearAllOptions: 'விருப்பங்களைக் கேள்',
    stopVoice: 'நிறுத்து',
    voiceExamples: 'சொல்லுங்கள்: "Call Police" • "Call Ambulance" • "Register family" • "தண்ணீர் எங்கே?"',
    tapToCallNow: 'இப்போது அழைக்க தட்டவும்',
    close: 'மூடு',
    policeTitle: 'காவல்துறை அழைப்பு (100)',
    policeSub: 'பாதுகாப்பு உதவி, திருட்டு, கூட்ட நெரிசல்',
    policeSpeak: 'காவல்துறை உதவி எண் 100. அமைதியாக இருங்கள். இப்போது 100 பொத்தானைத் தட்டி அழைக்கவும்.',
    policeQuery: 'காவல்துறை 100 அவசர உதவி தேவை',
    ambulanceTitle: 'ஆம்புலன்ஸ் அழைப்பு (108)',
    ambulanceSub: 'மருத்துவ அவசரம், காயம், மயக்கம்',
    ambulanceSpeak: 'ஆம்புலன்ஸ் உதவி எண் 108. நோயாளியுடன் இருந்து 108 பொத்தானைத் தட்டவும்.',
    ambulanceQuery: 'ஆம்புலன்ஸ் 108 மருத்துவ அவசர உதவி தேவை',
    childHelpTitle: 'குழந்தை உதவி (1098)',
    childHelpSub: 'காணாமல் போன குழந்தை உதவி',
    childHelpSpeak: 'குழந்தை உதவி எண் 1098. குழந்தையைப் பாதுகாப்பாக வைத்து 1098 எண்ணை அழைக்கவும்.',
    registerTitle: 'குரல் குடும்பப் பதிவு',
    registerSub: 'பெயர்களைச் சொல்லி கைப்பட்டை பெறுங்கள்',
    registerSpeak: 'உங்கள் குடும்பத்தை எளிதாகப் பதிவு செய்வோம். முதலில் உங்கள் முழுப் பெயரைச் சொல்லுங்கள்.',
    allOptionsSpoken: 'காவல்துறைக்கு சிவப்பு 100 பொத்தானைத் தட்டவும். ஆம்புலன்ஸுக்கு ஆரஞ்சு 108 பொத்தானைத் தட்டவும். குழந்தை உதவிக்கு 1098 தட்டவும். குடும்பப் பதிவுக்கு பச்சை பொத்தானைத் தட்டவும்.',
    wizardTitle: 'எளிய குரல் குடும்பப் பதிவு',
    wizardSub: 'பேசி அல்லது தட்டச்சு செய்து 4 எளிய கேள்விகளுக்குப் பதிலளிக்கவும்.',
    guidedModeLabel: 'படிப்படியாக (எளிது)',
    quickModeLabel: 'எல்லாம் ஒரே நேரத்தில்',
    hearQuestion: 'கேள்வியைக் கேள்',
    speakAnswer: 'மைக் தட்டிப் பேசுங்கள்',
    listeningShort: 'கேட்கிறது...',
    step1Label: 'படி 1 / 4: உங்கள் பெயர் (குடும்பத் தலைவர்)',
    step1Prompt: 'உங்கள் முழுப் பெயர் என்ன?',
    step1Placeholder: 'எடுத்துக்காட்டு: ராமுலு',
    step2Label: 'படி 2 / 4: கைபேசி எண்',
    step2Prompt: 'உங்கள் 10 இலக்க கைபேசி எண்ணைச் சொல்லுங்கள்.',
    step2Placeholder: 'எடுத்துக்காட்டு: 8688662320',
    step3Label: 'படி 3 / 4: உடன் வரும் குடும்பத்தினர்',
    step3Prompt: 'குடும்ப உறுப்பினர்களின் பெயர்கள் மற்றும் வயதைச் சொல்லுங்கள்.',
    step3Placeholder: 'எடுத்துக்காட்டு: லட்சுமி 60, சாய் 6',
    step4Label: 'படி 4 / 4: பிரிந்தால் சந்திக்கும் இடம்',
    step4Prompt: 'பிரிந்தால் சந்திக்கும் பாதுகாப்பான இடத்தைத் தேர்ந்தெடுக்கவும்.',
    addPersonBtn: '+ நபரைச் சேர்',
    nextStep: 'அடுத்து',
    prevStep: 'பின்',
    fillFormBtn: 'படிவத்தை நிரப்புக',
    useSampleBtn: 'மாதிரி நிரப்புக',
    voiceHelperTitle: 'எளிய குரல் உதவியாளர்',
    voiceHelperSub: 'காவல்துறை, ஆம்புலன்ஸ், பதிவு அல்லது வசதிகளுக்குப் பேசுங்கள்',
    openFullAssistant: 'முழு குரல் உதவியாளரைத் திறக்கவும்',
  },
  kn: {
    quickActionsTitle: 'ಸುಲಭ ಧ್ವನಿ ಮತ್ತು 1-ಟ್ಯಾಪ್ ಸಹಾಯ ಆಯ್ಕೆಗಳು',
    quickActionsSubtitle: 'ದೊಡ್ಡ ಬಟನ್ ಒತ್ತಿ ಅಥವಾ ಮೈಕ್ ಒತ್ತಿ ಹೇಳಿ: "ಪೊಲೀಸ್", "ಆಂಬ್ಯುಲೆನ್ಸ್", ಅಥವಾ "ನೋಂದಣಿ".',
    hearAllOptions: 'ಆಯ್ಕೆಗಳನ್ನು ಕೇಳಿ',
    stopVoice: 'ನಿಲ್ಲಿಸಿ',
    voiceExamples: 'ಹೇಳಿ: "Call Police" • "Call Ambulance" • "Register family" • "ನೀರು ಎಲ್ಲಿದೆ?"',
    tapToCallNow: 'ಈಗ ಕರೆ ಮಾಡಲು ಒತ್ತಿ',
    close: 'ಮುಚ್ಚಿ',
    policeTitle: 'ಪೊಲೀಸ್‌ಗೆ ಕರೆ (100)',
    policeSub: 'ಸುರಕ್ಷತಾ ಸಹಾಯ, ಕಳ್ಳತನ, ಜನಸಂದಣಿ',
    policeSpeak: 'ಪೊಲೀಸ್ ಸಹಾಯವಾಣಿ 100. ಶಾಂತವಾಗಿರಿ ಮತ್ತು ಕರೆ 100 ಬಟನ್ ಒತ್ತಿ.',
    policeQuery: 'ಪೊಲೀಸ್ 100 ತುರ್ತು ಸಹಾಯ ಬೇಕು',
    ambulanceTitle: 'ಆಂಬ್ಯುಲೆನ್ಸ್‌ಗೆ ಕರೆ (108)',
    ambulanceSub: 'ವೈದ್ಯಕೀಯ ತುರ್ತು, ಗಾಯ, ಮೂರ್ಛೆ',
    ambulanceSpeak: 'ಆಂಬ್ಯುಲೆನ್ಸ್ 108. ರೋಗಿಯ ಬಳಿ ಇದ್ದು ಕರೆ 108 ಬಟನ್ ಒತ್ತಿ.',
    ambulanceQuery: 'ಆಂಬ್ಯುಲೆನ್ಸ್ 108 ವೈದ್ಯಕೀಯ ತುರ್ತು ಸಹಾಯ ಬೇಕು',
    childHelpTitle: 'ಮಕ್ಕಳ ಸಹಾಯ (1098)',
    childHelpSub: 'ಕಾಣೆಯಾದ ಮಕ್ಕಳ ಸಹಾಯವಾಣಿ',
    childHelpSpeak: 'ಮಕ್ಕಳ ಸಹಾಯವಾಣಿ 1098. ಮಗುವನ್ನು ಸುರಕ್ಷಿತವಾಗಿರಿಸಿ 1098 ಕ್ಕೆ ಕರೆ ಮಾಡಿ.',
    registerTitle: 'ಧ್ವನಿ ಕುಟುಂಬ ನೋಂದಣಿ',
    registerSub: 'ಹೆಸರು ಹೇಳಿ ಕೈಪಟ್ಟಿ ಪಡೆಯಿರಿ',
    registerSpeak: 'ನಿಮ್ಮ ಕುಟುಂಬವನ್ನು ಸುಲಭವಾಗಿ ನೋಂದಾಯಿಸೋಣ. ಮೊದಲು ನಿಮ್ಮ ಪೂರ್ಣ ಹೆಸರನ್ನು ಹೇಳಿ.',
    allOptionsSpoken: 'ಪೊಲೀಸ್‌ಗಾಗಿ ಕೆಂಪು 100 ಬಟನ್ ಒತ್ತಿ. ಆಂಬ್ಯುಲೆನ್ಸ್‌ಗಾಗಿ ಕಿತ್ತಳೆ 108 ಬಟನ್ ಒತ್ತಿ. ಮಕ್ಕಳ ಸಹಾಯಕ್ಕಾಗಿ 1098 ಒತ್ತಿ. ಕುಟುಂಬ ನೋಂದಣಿಗಾಗಿ ಹಸಿರು ಬಟನ್ ಒತ್ತಿ.',
    wizardTitle: 'ಸುಲಭ ಧ್ವನಿ ಕುಟುಂಬ ನೋಂದಣಿ',
    wizardSub: '4 ಸರಳ ಪ್ರಶ್ನೆಗಳಿಗೆ ಧ್ವನಿ ಅಥವಾ ಟೈಪ್ ಮೂಲಕ ಉತ್ತರಿಸಿ.',
    guidedModeLabel: 'ಹಂತ-ಹಂತವಾಗಿ (ಸುಲಭ)',
    quickModeLabel: 'ಒಂದೇ ಬಾರಿ ಹೇಳಿ',
    hearQuestion: 'ಪ್ರಶ್ನೆ ಕೇಳಿ',
    speakAnswer: 'ಮೈಕ್ ಒತ್ತಿ ಮಾತನಾಡಿ',
    listeningShort: 'ಕೇಳುತ್ತಿದೆ...',
    step1Label: 'ಹಂತ 1 / 4: ನಿಮ್ಮ ಹೆಸರು',
    step1Prompt: 'ನಿಮ್ಮ ಪೂರ್ಣ ಹೆಸರು ಏನು?',
    step1Placeholder: 'ಉದಾಹರಣೆ: ರಾಮುಲು',
    step2Label: 'ಹಂತ 2 / 4: ಮೊಬೈಲ್ ಸಂಖ್ಯೆ',
    step2Prompt: 'ನಿಮ್ಮ 10 ಅಂಕಿಯ ಮೊಬೈಲ್ ಸಂಖ್ಯೆಯನ್ನು ಹೇಳಿ.',
    step2Placeholder: 'ಉದಾಹರಣೆ: 8688662320',
    step3Label: 'ಹಂತ 3 / 4: ಕುಟುಂಬ ಸದಸ್ಯರು',
    step3Prompt: 'ನಿಮ್ಮೊಂದಿಗೆ ಇರುವ ಕುಟುಂಬದವರ ಹೆಸರು ಮತ್ತು ವಯಸ್ಸು ಹೇಳಿ.',
    step3Placeholder: 'ಉದಾಹರಣೆ: ಲಕ್ಷ್ಮಿ 60, ಸಾಯಿ 6',
    step4Label: 'ಹಂತ 4 / 4: ಭೇಟಿಯಾಗುವ ಸ್ಥಳ',
    step4Prompt: 'ಬೇರ್ಪಟ್ಟರೆ ಭೇಟಿಯಾಗುವ ಸುರಕ್ಷಿತ ಸ್ಥಳವನ್ನು ಆರಿಸಿ.',
    addPersonBtn: '+ ವ್ಯಕ್ತಿ ಸೇರಿಸಿ',
    nextStep: 'ಮುಂದೆ',
    prevStep: 'ಹಿಂದೆ',
    fillFormBtn: 'ಫಾರ್ಮ್ ಭರ್ತಿ ಮಾಡಿ',
    useSampleBtn: 'ಮಾದರಿ ತುಂಬಿ',
    voiceHelperTitle: 'ಸುಲಭ ಧ್ವನಿ ಸಹಾಯಕ',
    voiceHelperSub: 'ಪೊಲೀಸ್, ಆಂಬ್ಯುಲೆನ್ಸ್, ನೋಂದಣಿಗಾಗಿ ಮಾತನಾಡಿ',
    openFullAssistant: 'ಪೂರ್ಣ ಧ್ವನಿ ಸಹಾಯಕ ತೆರೆಯಿರಿ',
  },
  bn: {
    quickActionsTitle: 'সহজ ভয়েস ও ১-ট্যাপ সাহায্য বিকল্প',
    quickActionsSubtitle: 'বড় বোতামে ট্যাপ করুন বা মাইক চেপে বলুন: "পুলিশ", "অ্যাম্বুলেন্স", বা "নিবন্ধন"।',
    hearAllOptions: 'বিকল্প শুনুন',
    stopVoice: 'থামুন',
    voiceExamples: 'বলুন: "Call Police" • "Call Ambulance" • "Register family" • "জল কোথায়?"',
    tapToCallNow: 'এখনই কল করুন',
    close: 'বন্ধ করুন',
    policeTitle: 'পুলিশে কল করুন (100)',
    policeSub: 'নিরাপত্তা সাহায্য, চুরি, ভিড় সমস্যা',
    policeSpeak: 'পুলিশ হেল্পলাইন ১০০। শান্ত থাকুন এবং স্ক্রিনে বড় ১০০ বোতামে ট্যাপ করুন।',
    policeQuery: 'পুলিশ 100 জরুরি সাহায্য দরকার',
    ambulanceTitle: 'অ্যাম্বুলেন্স কল করুন (108)',
    ambulanceSub: 'চিকিৎসা জরুরি, আঘাত, অজ্ঞান',
    ambulanceSpeak: 'অ্যাম্বুলেন্স ১০৮। রোগীর কাছে থাকুন এবং বড় ১০৮ বোতামে ট্যাপ করুন।',
    ambulanceQuery: 'অ্যাম্বুলেন্স 108 জরুরি চিকিৎসা সাহায্য দরকার',
    childHelpTitle: 'শিশু সাহায্য (1098)',
    childHelpSub: 'হারানো শিশুর হেল্পলাইন',
    childHelpSpeak: 'শিশু হেল্পলাইন ১০৯৮। শিশুকে নিরাপদে রেখে ১০৯৮ এ কল করুন।',
    registerTitle: 'ভয়েস পরিবার নিবন্ধন',
    registerSub: 'নাম বলে সুরক্ষা ব্যান্ড পান',
    registerSpeak: 'চলুন সহজ ধাপে আপনার পরিবার নিবন্ধন করি। প্রথমে আপনার পুরো নাম বলুন।',
    allOptionsSpoken: 'পুলিশের জন্য লাল ১০০ বোতাম চাপুন। অ্যাম্বুলেন্সের জন্য কমলা ১০৮ বোতাম চাপুন। শিশু সাহায্যের জন্য ১০৯৮ চাপুন। পরিবার নিবন্ধনের জন্য সবুজ বোতাম চাপুন।',
    wizardTitle: 'সহজ ভয়েস পরিবার নিবন্ধন',
    wizardSub: '৪টি সহজ প্রশ্নের উত্তর দিন।',
    guidedModeLabel: 'ধাপে ধাপে (সহজ)',
    quickModeLabel: 'একসাথে বলুন',
    hearQuestion: 'প্রশ্ন শুনুন',
    speakAnswer: 'মাইক চেপে বলুন',
    listeningShort: 'শুনছি...',
    step1Label: 'ধাপ ১ / ৪: আপনার নাম',
    step1Prompt: 'আপনার পুরো নাম কী?',
    step1Placeholder: 'উদাহরণ: রামুলু',
    step2Label: 'ধাপ ২ / ৪: মোবাইল নম্বর',
    step2Prompt: 'আপনার ১০ সংখ্যার মোবাইল নম্বর বলুন।',
    step2Placeholder: 'উদাহরণ: 8688662320',
    step3Label: 'ধাপ ৩ / ৪: পরিবারের সদস্য',
    step3Prompt: 'আপনার সাথে থাকা পরিবারের সদস্যদের নাম ও বয়স বলুন।',
    step3Placeholder: 'উদাহরণ: লক্ষ্মী ৬০, সাই ৬',
    step4Label: 'ধাপ ৪ / ৪: আলাদা হলে দেখা করার স্থান',
    step4Prompt: 'আলাদা হয়ে গেলে দেখা করার নিরাপদ স্থান বেছে নিন।',
    addPersonBtn: '+ ব্যক্তি যোগ করুন',
    nextStep: 'পরবর্তী',
    prevStep: 'পিছনে',
    fillFormBtn: 'ফর্ম পূরণ করুন',
    useSampleBtn: 'নমুনা ব্যবহার করুন',
    voiceHelperTitle: 'সহজ ভয়েস সহায়ক',
    voiceHelperSub: 'পুলিশ, অ্যাম্বুলেন্স বা নিবন্ধনের জন্য বলুন বা ট্যাপ করুন',
    openFullAssistant: 'সম্পূর্ণ ভয়েস সহায়ক খুলুন',
  },
};

export function getVoiceCopy(lang: AssistantLanguageCode): LocalizedVoiceCopy {
  return VOICE_UI_COPY[lang] || VOICE_UI_COPY.en;
}

/**
 * Recognizes high-priority spoken/typed voice assistant quick actions in 7 languages.
 */
export function detectVoiceQuickAction(text: string): VoiceQuickActionId | null {
  const lower = (text || '').trim().toLowerCase();
  if (!lower) return null;

  if (
    /(\b1098\b|child\s*help|childline|చైల్డ్\s*హెల్ప్|चाइल्ड\s*हेल्प|ଶିଶୁ\s*ସହାୟତା|குழந்தை\s*உதவி)/i.test(lower)
  ) {
    return 'call_child_help';
  }

  if (
    /(call\s*police|\bpolice\b|\b100\b|cop\b|theft|robbery|పోలీస|పోలీస్|पुलिस|पुलीस|ପୋଲିସ|போலீஸ்|காவல்|ಪೊಲೀಸ್|পুলিশ)/i.test(
      lower
    )
  ) {
    return 'call_police';
  }

  if (
    /(call\s*ambulance|\bambulance\b|\b108\b|fainted|heart\s*attack|chest\s*pain|bleeding|unconscious|అంబులెన్స్|ఆంబులెన్స్|एम्बुलेंस|आम्बुलेंस|ଆମ୍ବୁଲାନ୍ସ|ஆம்புலன்ஸ்|ಆಂಬ್ಯುಲೆನ್ಸ್|অ্যাম্বুলেন্স)/i.test(
      lower
    )
  ) {
    return 'call_ambulance';
  }

  if (
    /(register\s*(?:my\s*)?family|family\s*registration|voice\s*registration|add\s*(?:my\s*)?family|new\s*wristband|నమోదు|రిజిస్టర్|కుటుంబ\s*నమోదు|पंजीकरण|रजिस्टर|परिवार\s*जोड़|ପଞ୍ଜୀକରଣ|பதிவு|குடும்பப்\s*பதிவு|ನೋಂದಣಿ|নিবন্ধন)/i.test(
      lower
    )
  ) {
    return 'register_family';
  }

  return null;
}

export function speakCalmly(text: string, lang: AssistantLanguageCode, slow = false): boolean {
  if (typeof window === 'undefined' || !('speechSynthesis' in window) || lang === 'or' || !text.trim()) {
    return false;
  }
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = getBcp47ForLanguage(lang);
    utter.rate = slow ? 0.8 : 0.95;
    window.speechSynthesis.speak(utter);
    return true;
  } catch {
    return false;
  }
}

export function stopSpeaking(): void {
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
  }
}

/**
 * Starts a single-utterance Web Speech Recognition session. Returns stop() handle or null if unavailable.
 */
export function startSingleSpeechRecognition(
  lang: AssistantLanguageCode,
  handlers: {
    onResult: (transcript: string) => void;
    onError?: () => void;
    onEnd?: () => void;
  }
): (() => void) | null {
  if (typeof window === 'undefined' || lang === 'or') return null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
  if (!SpeechRec) return null;

  const rec = new SpeechRec();
  rec.lang = getBcp47ForLanguage(lang);
  rec.interimResults = false;
  rec.maxAlternatives = 1;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  rec.onresult = (ev: any) => {
    const transcript = ev.results?.[0]?.[0]?.transcript || '';
    if (transcript) handlers.onResult(transcript);
  };
  rec.onerror = () => handlers.onError?.();
  rec.onend = () => handlers.onEnd?.();

  rec.start();
  return () => {
    try {
      rec.stop();
    } catch {
      // ignore
    }
  };
}

const NUMBER_WORDS: Record<string, string> = {
  zero: '0',
  oh: '0',
  one: '1',
  two: '2',
  three: '3',
  four: '4',
  five: '5',
  six: '6',
  seven: '7',
  eight: '8',
  nine: '9',
};

export function extractSpokenPhoneDigits(text: string): string {
  const withDigits = text
    .toLowerCase()
    .split(/\s+/)
    .map((tok) => NUMBER_WORDS[tok] ?? tok)
    .join('');
  const digits = withDigits.replace(/\D/g, '');
  if (digits.length >= 10) {
    return digits.length === 12 && digits.startsWith('91') ? `+${digits}` : digits.slice(-10);
  }
  return digits;
}

export function toUiLang(lang: AssistantLanguageCode): LanguageCode {
  return (['te', 'hi', 'or', 'ta', 'kn', 'en'].includes(lang) ? lang : 'en') as LanguageCode;
}

export function parseSingleMemberVoice(
  text: string,
  lang: AssistantLanguageCode,
  isLeader = false
): VoiceFamilyDraft['members'][number] | null {
  const cleaned = text.trim();
  if (!cleaned) return null;
  const uiLang = toUiLang(lang);
  const ageMatch = cleaned.match(/(\d{1,3})/);
  const ageNum = ageMatch ? Math.min(110, Math.max(1, Number(ageMatch[1]))) : isLeader ? 38 : 30;
  const nameRaw = cleaned
    .replace(/\b(?:my|name|is|age|aged|yrs?|years?|old|saal|వయసు|उम्र|and|with)\b/gi, ' ')
    .replace(/\d+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const fullName = nameRaw || (isLeader ? 'Family Leader' : 'Family Member');
  const ageGroup: AgeGroup = ageNum < 15 ? 'child' : ageNum >= 60 ? 'elderly' : 'adult';
  return {
    full_name: fullName,
    age: String(ageNum),
    age_group: ageGroup,
    gender: /devi|sita|lakshmi|padma|amma|girl|daughter|wife|female|sister|mother/i.test(cleaned) ? 'female' : 'male',
    relationship: isLeader ? 'leader' : ageGroup === 'child' ? 'child' : 'member',
    preferred_language: uiLang,
    medical_flags: '',
  };
}

export function parseVoiceFamilyPrompt(text: string, lang: AssistantLanguageCode): VoiceFamilyDraft {
  const cleaned = text.trim();
  const phoneMatch = cleaned.match(/(?:\+?\d[\d\s-]{8,}\d)/);
  const phone = phoneMatch ? phoneMatch[0].replace(/[\s-]/g, '') : '+918688662320';
  const uiLang = toUiLang(lang);

  // Extract name-age pairs like "Ramulu age 65, Sai age 6" or "Sita 34, Ravi 8"
  const pairRegex = /([A-Za-z\u0900-\u0C7F]{2,24})(?:\s+(?:age|aged|yrs?|saal|వయసు))?\s*(\d{1,2})/gi;
  const members: VoiceFamilyDraft['members'] = [];
  let match: RegExpExecArray | null;
  while ((match = pairRegex.exec(cleaned)) !== null) {
    const rawName = match[1]
      .replace(/^(?:my|name|is|with|grandson|son|daughter|wife|husband|and|naa|peru|mera|naam)$/i, '')
      .trim();
    const ageNum = Number(match[2]);
    if (!rawName || rawName.length < 2 || Number.isNaN(ageNum)) continue;
    const ageGroup: AgeGroup = ageNum < 15 ? 'child' : ageNum >= 60 ? 'elderly' : 'adult';
    members.push({
      full_name: rawName,
      age: String(ageNum),
      age_group: ageGroup,
      gender: /devi|sita|lakshmi|padma|amma|girl|daughter|wife/i.test(rawName) ? 'female' : 'male',
      relationship: members.length === 0 ? 'leader' : ageGroup === 'child' ? 'child' : 'member',
      preferred_language: uiLang,
      medical_flags: '',
    });
  }

  if (members.length === 0) {
    const fallbackName = cleaned.split(/[,.]/)[0].slice(0, 28).trim() || 'Pilgrim Family Leader';
    members.push({
      full_name: fallbackName,
      age: '62',
      age_group: 'elderly',
      gender: 'male',
      relationship: 'leader',
      preferred_language: uiLang,
      medical_flags: '',
    });
  }

  const meetingPoint = /kotilingala/i.test(cleaned)
    ? 'Kotilingala Temple Mandapam'
    : /kovvur/i.test(cleaned)
    ? 'Kovvur Ferry Terminal Pavilion'
    : 'Pushkar Ghat Clock Tower Gate';

  return {
    leaderName: members[0].full_name,
    guardianPhone: phone,
    safeMeetingPoint: meetingPoint,
    preferredLanguage: uiLang,
    members,
  };
}

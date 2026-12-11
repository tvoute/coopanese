// The address of the relay in tools/feedback-relay/: where the Feedback screen sends notes and where the automatic
// backup keeps its copies. Not a secret (the relay holds the only secret). Left empty, feedback and backup stay hidden.
export const FEEDBACK_URL = 'https://script.google.com/macros/s/AKfycbyTFX6lnxysohLf4sGMoiHuHSuwndYCKIpqwVdEJhWqUPpGQ_ZdNHNm1wJcghrssibV/exec';
// Sound on a silenced iPhone (see "playing on a silenced iPhone" in js/speech.js). 'demo': only the demo plays through
// the ring/silent switch, so it can be tried on a real phone before a learner gets it. 'all': everyone. 'off': nobody.
export const SOUND_ON_SILENT = 'demo';

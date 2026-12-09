// Where each courier shows tracking, and anything the reader should know about that page.
// To add a courier: add its tracking page here. Kimi reads whatever the page shows.

const clean = n => String(n || '').replace(/\s+/g, '');

const DPD = {
  'united kingdom': 'https://www.dpd.co.uk/apps/tracking/?reference=',
  'uk': 'https://www.dpd.co.uk/apps/tracking/?reference=',
  'ireland': 'https://dpd.ie/tracking?consignmentNumber=',
  'france': 'https://www.dpd.fr/trace/',
  'poland': 'https://tracktrace.dpd.com.pl/parcelDetails?typ=1&p1=',
  'netherlands': 'https://www.dpdgroup.com/nl/mydpd/my-parcels/search?lang=en&parcelNumber=',
  'belgium': 'https://www.dpdgroup.com/be/mydpd/my-parcels/search?lang=en&parcelNumber=',
  'switzerland': 'https://www.dpdgroup.com/ch/mydpd/my-parcels/search?lang=en&parcelNumber=',
  'czechia': 'https://www.dpdgroup.com/cz/mydpd/my-parcels/search?lang=en&parcelNumber=',
  'austria': 'https://www.mydpd.at/meine-pakete?pknr=',
};

export function trackingPage(courier, number, country) {
  const n = encodeURIComponent(clean(number));
  if (courier === 'Aramex' || courier === 'Shop and Ship') return 'https://www.aramex.com/track/results?ShipmentNumber=' + n;
  if (courier === 'Royal Mail') return 'https://www.royalmail.com/track-your-item#/tracking-results/' + n;
  if (courier === 'USPS') return 'https://tools.usps.com/go/TrackConfirmAction?tLabels=' + n;
  if (courier === 'DPD') return (DPD[String(country || '').trim().toLowerCase()] || 'https://tracking.dpd.de/status/en_US/parcel/') + n;
  return 'https://t.17track.net/en#nums=' + n;
}

// Buttons that reveal the full history on courier pages. Pressed when present, ignored when not.
export const EXPAND = /^(see all tracking history|tracking history|see more|show more|show all|view more|view details|shipment history|full history|more details|see full history|show full tracking history)$/i;
// Cookie banners that would otherwise cover the page.
export const COOKIES = /^(accept all( cookies)?|accept( cookies)?|allow all|i accept|agree|got it|ok)$/i;

// Signs that the site refused the hidden browser instead of showing tracking.
export const BLOCKED = /access denied|are you a robot|verify you are (a )?human|unusual traffic|captcha|request blocked|pardon our interruption|checking your browser/i;

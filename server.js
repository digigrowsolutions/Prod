const express = require('express');
const cors = require('cors');
const axios = require('axios');
const xml2js = require('xml2js');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = 1125;
app.use(cors());
app.use(express.json({ limit: '90mb' }));
app.use(express.urlencoded({ extended: true, limit: '90mb' }));

const parser = new xml2js.Parser({
  explicitArray: false,
  ignoreAttrs: false,
  mergeAttrs: true,
});
const UAPI_USERNAME = 'Universal API/uAPI5569173161-adb2b512';
const UAPI_PASSWORD = 'sH$8S{5mb2';
const UAPI_BRANCH_CODE = 'P7238777';
const UAPI_URL =
  'https://apac.universal-api.pp.travelport.com/B2BGateway/connect/uAPI/AirService';
const Endpoint =
  'https://emea.universal-api.pp.travelport.com/B2BGateway/connect/uAPI/UniversalRecordService';

// Create a writable stream for logging
const logStream = fs.createWriteStream(
  path.join(__dirname, 'logs', 'xmlLogs.txt'),
  { flags: 'a' },
);

// Ensure the logs directory exists
if (!fs.existsSync(path.join(__dirname, 'logs'))) {
  fs.mkdirSync(path.join(__dirname, 'logs'));
}

// Override console.log
const originalLog = console.log;
console.log = function (...args) {
  originalLog.apply(console, args);
  const logMessage =
    args
      .map((arg) =>
        typeof arg === 'string' ? arg : JSON.stringify(arg, null, 2),
      )
      .join(' ') + '\n';
  logStream.write(logMessage);
};

function logInfo(message, data) {
  console.info(`[INFO] ${message}`, data);
}

function logError(message, data) {
  console.error(`[ERROR] ${message}`, data);
}

app.get('/', (req, res) => {
  res.send('API is running...');
});

function generatePassengerXML(adults = 1, children = 0, infants = 0) {
  let passengerXML = '';
  const adultCount = parseInt(adults) || 1;
  const childCount = parseInt(children) || 0;
  const infantCount = parseInt(infants) || 0;

  for (let i = 0; i < adultCount; i++) {
    passengerXML += `<com:SearchPassenger BookingTravelerRef="ADT${
      i + 1
    }" Code="ADT" Age="30" />`;
  }
  for (let i = 0; i < childCount; i++) {
    passengerXML += `<com:SearchPassenger BookingTravelerRef="CNN${
      i + 1
    }" Code="CNN" Age="10" />`;
  }
  for (let i = 0; i < infantCount; i++) {
    passengerXML += `<com:SearchPassenger BookingTravelerRef="INF${
      i + 1
    }" Code="INF" Age="01" PricePTCOnly="true" />`;
  }
  return passengerXML;
}

function processFlightSegments(segments, origin, destination) {
  const trip = {
    type: segments.length === 1 ? 'direct' : 'connecting',
    legs: [],
    fullTrip: '',
  };

  segments.forEach((segment) => {
    const leg = {
      Key: segment.Key,
      Origin: segment.Origin,
      Destination: segment.Destination,
      FlightNumber: segment.FlightNumber,
      Carrier: segment.Carrier,
      DepartureTime: segment.DepartureTime,
      ArrivalTime: segment.ArrivalTime,
      FlightTime: parseInt(segment.FlightTime) ,
      Group: segment.Group ,
      Equipment: segment.Equipment,
      Distance: segment.Distance,
      ETicketability: segment.ETicketability || 'Yes',
      ChangeOfPlane: segment.ChangeOfPlane || 'false',
      ParticipantLevel: segment.ParticipantLevel || 'Secure Sell',
      LinkAvailability: segment.LinkAvailability || 'true',
      PolledAvailabilityOption:
        segment.PolledAvailabilityOption || 'Polled avail used',
      OptionalServicesIndicator: segment.OptionalServicesIndicator || 'true',
      AvailabilitySource: segment.AvailabilitySource || 'S',
      AvailabilityDisplayType:
        segment.AvailabilityDisplayType || 'Fare Shop/Optimal Shop',
      ProviderCode: segment.ProviderCode || '1G',
      FlightDetailsRef: segment.FlightDetailsRef,
    };
    trip.legs.push(leg);
  });

  if (trip.type === 'direct') {
    trip.fullTrip = `${origin} to ${destination} (direct)`;
  } else {
    trip.fullTrip = `${origin} to ${destination} with ${
      segments.length - 1
    } stop(s): `;
    trip.fullTrip += trip.legs
      .map((leg) => `${leg.Origin} to ${leg.Destination}`)
      .join(' then ');
  }
  return trip;
}
// New /api/aircode endpoint

app.post('/api/search-flights', async (req, res) => {
  try {
    const {
      origin,
      destination,
      departureDate,
      returnDate,
      adults,
      children,
      infants,
      bookingClass,
    } = req.body;
    console.log('Received Search Request:', req.body);
    const traceId = `TRACE_${Date.now()}`;

    const cabinClassType = bookingClass
      ? bookingClass.replace(/\s+/g, '')
      : 'Economy';

    const searchRequestXML = `
      <soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/">
        <soap:Body>
          <air:LowFareSearchReq xmlns:com="http://www.travelport.com/schema/common_v52_0" 
            xmlns:air="http://www.travelport.com/schema/air_v52_0" AuthorizedBy="MNM" 
            SolutionResult="false" TraceId="${traceId}" TargetBranch="${UAPI_BRANCH_CODE}">
            <BillingPointOfSaleInfo xmlns="http://www.travelport.com/schema/common_v52_0" OriginApplication="UAPI"/>
            <air:SearchAirLeg>
              <air:SearchOrigin><com:CityOrAirport Code="${origin}" /></air:SearchOrigin>
              <air:SearchDestination><com:CityOrAirport Code="${destination}" /></air:SearchDestination>
              <air:SearchDepTime PreferredTime="${departureDate}" />
              <air:AirLegModifiers>
                <air:PreferredCabins>
                  <com:CabinClass Type="${cabinClassType}" />
                </air:PreferredCabins>
              </air:AirLegModifiers>
            </air:SearchAirLeg>
            ${
              returnDate
                ? `
            <air:SearchAirLeg>
              <air:SearchOrigin><com:CityOrAirport Code="${destination}" /></air:SearchOrigin>
              <air:SearchDestination><com:CityOrAirport Code="${origin}" /></air:SearchDestination>
              <air:SearchDepTime PreferredTime="${returnDate}" />
              <air:AirLegModifiers>
                <air:PreferredCabins>
                  <com:CabinClass Type="${cabinClassType}" />
                </air:PreferredCabins>
              </air:AirLegModifiers>
            </air:SearchAirLeg>`
                : ''
            }        
            <air:AirSearchModifiers FaresIndicator="AllFares" ETicketability="Yes">
              <air:PreferredProviders><com:Provider Code="1G"/></air:PreferredProviders>           
            </air:AirSearchModifiers>       
            ${generatePassengerXML(adults, children, infants)}    
            <air:AirPricingModifiers FaresIndicator="AllFares" ETicketability="Yes"> </air:AirPricingModifiers>
          </air:LowFareSearchReq>
        </soap:Body>
      </soap:Envelope>         
    `;

    console.log('Search XML Request:', searchRequestXML);

    const response = await axios.post(UAPI_URL, searchRequestXML, {
      headers: {
        'Content-Type': 'application/soap+xml;charset=UTF-8',
        SOAPAction:
          'http://www.travelport.com/service/air_v52_0/LowFareSearchReq',
        Authorization: `Basic ${Buffer.from(
          `${UAPI_USERNAME}:${UAPI_PASSWORD}`,
        ).toString('base64')}`,
        Connection: 'Keep-Alive',
        'Accept-Encoding': 'gzip',
      },
      responseType: 'text',
    });

    console.log('Search Raw Response:', response.data);

    parser.parseString(response.data, (err, result) => {
      if (err) {
        console.error('Error parsing XML:', err);
        return res.status(500).json({ error: 'Failed to parse XML response' });
      }
      const envelope = result['SOAP:Envelope'] || result['soapenv:Envelope'];
      if (!envelope)
        return res.status(500).json({ error: 'No Envelope found in response' });
      const body = envelope['SOAP:Body'] || envelope['soapenv:Body'];
      if (!body)
        return res.status(500).json({ error: 'No Body found in response' });
      const lowFareSearchRsp = body['air:LowFareSearchRsp'];
      if (!lowFareSearchRsp)
        return res.status(404).json({ error: 'No flight data returned' });

      const fault = body['SOAP:Fault'] || body['soapenv:Fault'];
      if (fault) {
        return res
          .status(500)
          .json({ error: fault.faultstring || 'API error' });
      }

      const airSegmentList =
        lowFareSearchRsp['air:AirSegmentList']?.['air:AirSegment'];
      // Normalize pricingSolutions to always be an array
      const airPricePointList =
        lowFareSearchRsp['air:AirPricePointList']?.['air:AirPricePoint'];
      const pricingSolutions =
        lowFareSearchRsp['air:AirPricingSolution'] ||
        (airPricePointList
          ? Array.isArray(airPricePointList)
            ? airPricePointList
            : [airPricePointList]
          : []) ||
        [];
      // Normalize airSegments to always be an array
      const airSegments = airSegmentList
        ? Array.isArray(airSegmentList)
          ? airSegmentList
          : [airSegmentList]
        : [];

      const flights = [];
      if (airSegmentList) {
        const segments = Array.isArray(airSegmentList)
          ? airSegmentList
          : [airSegmentList];
        segments.forEach((segment) => {
          flights.push({
            Key: segment.Key,
            Group: segment.Group || '0',
            Carrier: segment.Carrier,
            FlightNumber: segment.FlightNumber,
            Origin: segment.Origin,
            Destination: segment.Destination,
            DepartureTime: segment.DepartureTime,
            ArrivalTime: segment.ArrivalTime,
            FlightTime: segment.FlightTime || '0',
            Distance: segment.Distance || '0',
            ETicketability: segment.ETicketability || 'Yes',
            Equipment: segment.Equipment || 'UNK',
            ChangeOfPlane: segment.ChangeOfPlane || 'false',
            ParticipantLevel: segment.ParticipantLevel || 'Secure Sell',
            LinkAvailability: segment.LinkAvailability || 'true',
            PolledAvailabilityOption:
              segment.PolledAvailabilityOption ||
              'Cached status used. Polled avail exists',
            OptionalServicesIndicator:
              segment.OptionalServicesIndicator || 'true',
            AvailabilitySource: segment.AvailabilitySource || 'P',
            AvailabilityDisplayType:
              segment.AvailabilityDisplayType || 'Fare Shop/Optimal Shop',
            ProviderCode: segment?.['air:AirAvailInfo']?.ProviderCode,
            FlightDetailsRef: segment?.['air:FlightDetailsRef']?.Key,
          });
        });
      }

      const outboundFlights = flights.filter((f) => f.Group === '0');
      const returnFlights = flights.filter((f) => f.Group === '1');

      const trip = [];
      const outboundTrips = [];
      let currentOutboundTrip = [];
      outboundFlights.forEach((flight, index) => {
        if (index === 0 || currentOutboundTrip.length === 0) {
          currentOutboundTrip = [flight];
        } else if (
          currentOutboundTrip[currentOutboundTrip.length - 1].Destination ===
          flight.Origin
        ) {
          currentOutboundTrip.push(flight);
        } else {
          outboundTrips.push(
            processFlightSegments(currentOutboundTrip, origin, destination),
          );
          currentOutboundTrip = [flight];
        }
      });
      if (currentOutboundTrip.length > 0) {
        outboundTrips.push(
          processFlightSegments(currentOutboundTrip, origin, destination),
        );
      }
      trip.push(...outboundTrips);

      if (returnDate) {
        const returnTrips = [];
        let currentReturnTrip = [];
        returnFlights.forEach((flight, index) => {
          if (index === 0 || currentReturnTrip.length === 0) {
            currentReturnTrip = [flight];
          } else if (
            currentReturnTrip[currentReturnTrip.length - 1].Destination ===
            flight.Origin
          ) {
            currentReturnTrip.push(flight);
          } else {
            returnTrips.push(
              processFlightSegments(currentReturnTrip, destination, origin),
            );
            currentReturnTrip = [flight];
          }
        });
        if (currentReturnTrip.length > 0) {
          returnTrips.push(
            processFlightSegments(currentReturnTrip, destination, origin),
          );
        }
        trip.push(...returnTrips);
      }

      function normalizeArray(item) {
        return Array.isArray(item) ? item : item ? [item] : [];
      }

      function getSegmentRefs(pricingInfo) {
        let refs = [];
        if (pricingInfo?.['air:FlightOptionsList']?.['air:FlightOption']) {
          const flightOptions = normalizeArray(
            pricingInfo['air:FlightOptionsList']['air:FlightOption'],
          );
          flightOptions.forEach((option) => {
            const subOptions = normalizeArray(option['air:Option']);
            subOptions.forEach((subOption) => {
              const bookingInfos = normalizeArray(subOption['air:BookingInfo']);
              let segmentPair = bookingInfos.map((bi) => bi.SegmentRef);
              if (segmentPair.length > 0) {
                refs.push(segmentPair);
              }
            });
          });
        }
        return refs;
      }

      function arraysEqual(a, b) {
        return (
          Array.isArray(a) &&
          Array.isArray(b) &&
          a.length === b.length &&
          a.every((val, index) => val === b[index])
        );
      }

      function findBookingBySegments(pricingInfo, segmentRefs) {
        let matched = [];
        if (pricingInfo?.['air:FlightOptionsList']?.['air:FlightOption']) {
          const flightOptions = normalizeArray(
            pricingInfo['air:FlightOptionsList']['air:FlightOption'],
          );
          flightOptions.forEach((option) => {
            const subOptions = normalizeArray(option['air:Option']);
            subOptions.forEach((subOption) => {
              const bookingInfos = normalizeArray(subOption['air:BookingInfo']);
              const allRefs = bookingInfos.map((bi) => bi.SegmentRef);
              if (arraysEqual(allRefs, segmentRefs)) {
                matched.push(bookingInfos);
              }
            });
          });
        }
        return matched.length > 0 ? matched[0] : null;
      }

      function extractAllOptions(pricePoint) {
        const optionsList = [];
        const flightOptions =
          pricePoint?.['air:FlightOptionsList']?.['air:FlightOption'] || [];
        const normalizedOptions = normalizeArray(flightOptions);
        normalizedOptions.forEach((flightOption) => {
          const subOptions = normalizeArray(flightOption['air:Option']);
          subOptions.forEach((option) => {
            optionsList.push(option);
          });
        });
        return optionsList;
      }

      function getSegmentDetails(segmentRefs, airSegments) {
        return segmentRefs.map((ref) => {
          const segment = airSegments.find((segment) => segment.Key === ref);
          return segment || { segmentNotFound: ref };
        });
      }

      const pricingOptions = [];

      pricingSolutions.forEach((pricePoint, index) => {
        let pricingInfos = pricePoint?.['air:AirPricingInfo'] || [];
        if (!Array.isArray(pricingInfos)) {
          pricingInfos = [pricingInfos].filter(Boolean);
        }

        let adultInfo = pricingInfos.find(
          (info) => info?.['air:PassengerType']?.Code === 'ADT',
        );
        let childInfo = pricingInfos.find(
          (info) => info?.['air:PassengerType']?.Code === 'CNN',
        );
        let infantInfo = pricingInfos.find(
          (info) => info?.['air:PassengerType']?.Code === 'INF',
        );

        if (!adultInfo && !childInfo && !infantInfo) {
          console.log(`Missing data in AirPricePoint index ${index}`);
          return;
        }

        let adultRefs = getSegmentRefs(adultInfo);
        let childRefs = getSegmentRefs(childInfo || {});
        let infantRefs = getSegmentRefs(infantInfo || {});

        let matchedSegmentPairs = adultRefs.filter(
          (adultPair) =>
            childRefs.some((childPair) => arraysEqual(adultPair, childPair)) &&
            infantRefs.some((infantPair) => arraysEqual(adultPair, infantPair)),
        );

        let combinedBookingInfos = matchedSegmentPairs.map((pair) => ({
          segmentRefs: pair,
          segmentDetails: getSegmentDetails(pair, airSegments),
          adult: findBookingBySegments(adultInfo, pair),
          child: findBookingBySegments(childInfo || {}, pair),
          infant: findBookingBySegments(infantInfo || {}, pair),
        }));

        pricingOptions.push({
          airPricePointIndex: index,
          airPricePointDetails: {
            pricingInfoDetails: pricingInfos,
            flightOptionDetails:
              pricePoint?.['air:FlightOptionsList']?.['air:FlightOption'] || [],
            airOptionDetails: extractAllOptions(pricePoint),
          },
          bookingInfos: combinedBookingInfos,
        });
      });

      res.json({
        trip: trip.length > 0 ? trip : null,
        flights: flights,
        pricingOptions: pricingOptions,
        traceId,
        lowFareSearchRsp: lowFareSearchRsp,
      });
    });
  } catch (error) {
    console.error('Search Error:', {
      message: error.message,
      stack: error.stack,
      response: error.response?.data,
    });
    res.status(500).json({
      error:
        error.response?.data?.match(/<faultstring>(.*?)<\/faultstring>/)?.[1] ||
        'Failed to fetch flights',
    });
  }
});

app.post('/api/price-flight', async (req, res) => {
  try {
    const { flights, adults, children, infants, traceId } = req.body;

    if (!flights || !Array.isArray(flights) || flights.length === 0) {
      return res
        .status(400)
        .json({ error: 'Missing or invalid flight details' });
    }

    const groupFlightsMap = flights.reduce((acc, flight) => {
      const group = flight.Group || '0';
      if (!acc[group]) acc[group] = [];
      acc[group].push(flight);
      return acc;
    }, {});

    const airSegments = flights
      .map((flight, index) => {
        const distanceAttr =
          flight.Distance && flight.Distance !== '0'
            ? `Distance="${flight.Distance}"`
            : '';

        const group = flight.Group || '0';
        const groupFlights = groupFlightsMap[group];
        const currentIndexInGroup = groupFlights.findIndex(
          (f) => f.key === flight.Key,
        );
        const isNotLastInGroup =
          currentIndexInGroup !== groupFlights.length - 1;

        return `
          <air:AirSegment
            Key="${flight.Key}" Group="${flight.Group || '0'}" Carrier="${
              flight.Carrier || 'AI'
            }"
            FlightNumber="${flight.FlightNumber || '000'}" Origin="${
              flight.Origin
            }" Destination="${flight.Destination}"
            DepartureTime="${flight.DepartureTime}" ArrivalTime="${
              flight.ArrivalTime
            }" FlightTime="${flight.FlightTime}"
            ${distanceAttr} ETicketability="${
              flight.ETicketability || 'Yes'
            }" Equipment="${flight.Equipment || 'UNK'}"
            ChangeOfPlane="${
              flight.ChangeOfPlane || 'false'
            }" ParticipantLevel="${flight.ParticipantLevel || 'Secure Sell'}"
            LinkAvailability="${flight.LinkAvailability || 'true'}" 
            PolledAvailabilityOption="${
              flight.PolledAvailabilityOption || 'Polled avail used'
            }"
            OptionalServicesIndicator="${
              flight.OptionalServicesIndicator || 'true'
            }"
            AvailabilitySource="${flight.AvailabilitySource || 'S'}"
            AvailabilityDisplayType="${
              flight.AvailabilityDisplayType || 'Fare Shop/Optimal Shop'
            }" ProviderCode="1G"
          > ${isNotLastInGroup ? '<air:Connection/>' : ''}
          </air:AirSegment>
        `;
      })
      .join('');

    // console.log(airSegments);

    // Generate the SOAP request XML
    const priceRequestXML = `<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" 
      xmlns:ses="http://www.travelport.com/soa/common/security/SessionContext_v1" 
      xmlns:air="http://www.travelport.com/schema/air_v52_0" 
      xmlns:com="http://www.travelport.com/schema/common_v52_0">
      <soapenv:Body>
        <air:AirPriceReq xmlns:air="http://www.travelport.com/schema/air_v52_0" 
        xmlns:common="http://www.travelport.com/schema/common_v52_0" AuthorizedBy="MNM" CheckOBFees="All" 
        TargetBranch="${UAPI_BRANCH_CODE}" TraceId="${traceId}" FareRuleType="long">
        <common:BillingPointOfSaleInfo OriginApplication="UAPI" 
        xmlns:common="http://www.travelport.com/schema/common_v52_0"/>
        <air:AirItinerary>
            ${airSegments}           
        </air:AirItinerary>
        <air:AirPricingModifiers ETicketability="Yes" FaresIndicator="AllFares"> </air:AirPricingModifiers>
          ${generatePassengerXML(adults, children, infants)}
        </air:AirPriceReq>
      </soapenv:Body>
      </soapenv:Envelope>`;

    console.log(priceRequestXML);
    // Debug the raw request
    const requestConfig = {
      headers: {
        'Content-Type': 'application/soap+xml;charset=UTF-8',
        SOAPAction: 'http://www.travelport.com/service/air_v52_0/AirPriceReq',
        Authorization: `Basic ${Buffer.from(
          `${UAPI_USERNAME}:${UAPI_PASSWORD}`,
        ).toString('base64')}`,
        Connection: 'Keep-Alive',
        'Accept-Encoding': 'gzip',
      },
      responseType: 'text',
    };

    const response = await axios.post(UAPI_URL, priceRequestXML, requestConfig);

    console.log('Price Raw Response:', response.data);

    parser.parseString(response.data, (err, result) => {
      if (err) {
        console.error('Error parsing XML:', err);
        return res.status(500).json({
          error: 'Failed to parse XML response',
          details: err.message,
        });
      }

      const envelope = result['SOAP:Envelope'] || result['soapenv:Envelope'];
      if (!envelope) {
        console.error('No Envelope found in response:', result);
        return res.status(500).json({ error: 'No Envelope found in response' });
      }

      const body = envelope['SOAP:Body'] || envelope['soapenv:Body'];
      if (!body) {
        console.error('No Body found in response:', envelope);
        return res.status(500).json({ error: 'No Body found in response' });
      }

      const fault = body['SOAP:Fault'] || body['soapenv:Fault'];
      if (fault) {
        console.error('Fault in response:', fault);
        const faultMessage = fault.faultstring || 'Unknown error from provider';
        return res.status(400).json({
          error: faultMessage,
          details: fault.detail || 'No additional details',
        });
      }

      const airPriceRsp = body['air:AirPriceRsp'];
      if (!airPriceRsp) {
        console.error('No pricing data returned:', body);
        return res.status(400).json({ error: 'No pricing data returned' });
      }

      const airPriceResult = airPriceRsp['air:AirPriceResult'];
      if (!airPriceResult) {
        console.error('No pricing result found:', airPriceRsp);
        return res.status(400).json({ error: 'No pricing result found' });
      }

      const pricingSolution = airPriceResult['air:AirPricingSolution'];
      if (!pricingSolution) {
        console.error('No pricing solution found:', airPriceResult);
        return res.status(400).json({ error: 'No pricing solution found' });
      }

      const pricingArray = Array.isArray(pricingSolution)
        ? pricingSolution
        : [pricingSolution];

      res.status(200).json({
        pricing: pricingArray,
        airItinerary: airPriceRsp['air:AirItinerary'],
        traceId: traceId || `TRACE_${Date.now()}`,
      });
    });
  } catch (error) {
    console.error('Price Error:', {
      message: error.message,
      response: error.response?.data || 'No response data',
      status: error.response?.status,
      headers: error.response?.headers,
      config: error.config,
    });

    let errorMessage = 'Failed to fetch pricing';
    if (error.response?.data) {
      const match = error.response.data.match(
        /<faultstring>(.*?)<\/faultstring>/,
      );
      if (match && match[1]) {
        errorMessage = match[1];
      }
    }

    res.status(error.response?.status || 500).json({
      error: errorMessage,
      details: error.response?.data || 'No additional details',
    });
  }
});
app.post('/api/multi-city/search-flights', async (req, res) => {
  try {
    const { legs, adults, children, infants, bookingClass } = req.body;
    console.log('Received Multi-City Search Request:', req.body);

    // Validate input
    if (!legs || !Array.isArray(legs) || legs.length < 1 || legs.length > 6) {
      return res
        .status(400)
        .json({ error: 'Invalid legs array. Must have 1-6 legs.' });
    }
    for (let i = 0; i < legs.length; i++) {
      const leg = legs[i];
      if (!leg.origin || !leg.destination || !leg.departureDate) {
        return res
          .status(400)
          .json({ error: `Missing required fields for leg ${i + 1}` });
      }
      if (leg.origin === leg.destination) {
        return res
          .status(400)
          .json({
            error: `Origin and destination cannot be the same for leg ${i + 1}`,
          });
      }
      if (i > 0) {
        const prevLegDate = new Date(legs[i - 1].departureDate);
        const currentLegDate = new Date(leg.departureDate);
        if (currentLegDate <= prevLegDate) {
          return res
            .status(400)
            .json({
              error: `Departure date for leg ${i + 1} must be after leg ${i}`,
            });
        }
      }
    }

    const traceId = `TRACE_${Date.now()}`;

    // Construct XML for multi-city search
    const searchAirLegsXML = legs
      .map(
        (leg) => `
        <air:SearchAirLeg>
          <air:SearchOrigin><com:CityOrAirport Code="${leg.origin}" /></air:SearchOrigin>
          <air:SearchDestination><com:CityOrAirport Code="${leg.destination}" /></air:SearchDestination>
          <air:SearchDepTime PreferredTime="${leg.departureDate}" />
        </air:SearchAirLeg>
      `,
      )
      .join('');

    // Generate passenger XML
    let passengerXML = '';
    const adultCount = parseInt(adults) || 1;
    const childCount = parseInt(children) || 0;
    const infantCount = parseInt(infants) || 0;

    for (let i = 0; i < adultCount; i++) {
      passengerXML += `<com:SearchPassenger Code="ADT" Age="30" />`;
    }
    for (let i = 0; i < childCount; i++) {
      passengerXML += `<com:SearchPassenger Code="CNN" Age="10" />`;
    }
    for (let i = 0; i < infantCount; i++) {
      passengerXML += `<com:SearchPassenger Code="INF" Age="1" />`;
    }

    const searchRequestXML = `
      <soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/">
        <soap:Body>
          <air:LowFareSearchReq xmlns:com="http://www.travelport.com/schema/common_v52_0" 
            xmlns:air="http://www.travelport.com/schema/air_v52_0" AuthorizedBy="MNM" SolutionResult="false" 
            TraceId="${traceId}" TargetBranch="${UAPI_BRANCH_CODE}">
            <BillingPointOfSaleInfo xmlns="http://www.travelport.com/schema/common_v52_0" OriginApplication="UAPI"/>
            ${searchAirLegsXML}
            <air:AirSearchModifiers FaresIndicator="AllFares" ETicketability="Yes">
              <air:PreferredProviders><com:Provider Code="1G"/></air:PreferredProviders>
            </air:AirSearchModifiers>
            ${passengerXML}
          </air:LowFareSearchReq>
        </soap:Body>
      </soap:Envelope>
    `;

    console.log('Multi-City Search XML Request:', searchRequestXML);

    const response = await axios.post(UAPI_URL, searchRequestXML, {
      headers: {
        'Content-Type': 'application/soap+xml;charset=UTF-8',
        SOAPAction:
          'http://www.travelport.com/service/air_v52_0/LowFareSearchReq',
        Authorization: `Basic ${Buffer.from(
          `${UAPI_USERNAME}:${UAPI_PASSWORD}`,
        ).toString('base64')}`,
        Connection: 'Keep-Alive',
        'Accept-Encoding': 'gzip',
      },
      responseType: 'text',
    });

    console.log('Multi-City Search Raw Response:', response.data);

    parser.parseString(response.data, (err, result) => {
      if (err) {
        console.error('Error parsing XML:', err);
        return res.status(500).json({ error: 'Failed to parse XML response' });
      }
      const envelope = result['SOAP:Envelope'] || result['soapenv:Envelope'];
      if (!envelope)
        return res.status(500).json({ error: 'No Envelope found in response' });
      const body = envelope['SOAP:Body'] || envelope['soapenv:Body'];
      if (!body)
        return res.status(500).json({ error: 'No Body found in response' });
      const lowFareSearchRsp = body['air:LowFareSearchRsp'];
      if (!lowFareSearchRsp)
        return res.status(404).json({ error: 'No flight data returned' });

      const airSegmentList =
        lowFareSearchRsp['air:AirSegmentList']?.['air:AirSegment'];
      const airPricePoints =
        lowFareSearchRsp['air:AirPriceResult']?.['air:AirPricePoint'] || [];

      const flights = [];
      if (airSegmentList) {
        const segments = Array.isArray(airSegmentList)
          ? airSegmentList
          : [airSegmentList];
        segments.forEach((segment) => {
          flights.push({
            Key: segment.Key,
            Group: segment.Group || '0',
            Carrier: segment.Carrier,
            FlightNumber: segment.FlightNumber,
            Origin: segment.Origin,
            Destination: segment.Destination,
            DepartureTime: segment.DepartureTime,
            ArrivalTime: segment.ArrivalTime,
            FlightTime: segment.FlightTime || '0',
            Distance: segment.Distance || '0',
            ETicketability: segment.ETicketability || 'Yes',
            Equipment: segment.Equipment || 'UNK',
            ChangeOfPlane: segment.ChangeOfPlane || 'false',
            ParticipantLevel: segment.ParticipantLevel || 'Secure Sell',
            LinkAvailability: segment.LinkAvailability || 'true',
            PolledAvailabilityOption:
              segment.PolledAvailabilityOption ||
              'Cached status used. Polled avail exists',
            OptionalServicesIndicator:
              segment.OptionalServicesIndicator || 'true',
            AvailabilitySource: segment.AvailabilitySource || 'P',
            AvailabilityDisplayType:
              segment.AvailabilityDisplayType || 'Fare Shop/Optimal Shop',
            ProviderCode: segment?.['air:AirAvailInfo']?.ProviderCode,
            FlightDetailsRef: segment?.['air:FlightDetailsRef']?.Key,
          });
        });
      }

      // Group flights by leg (Group 0, 1, 2, 3, 4, 5)
      const trip = [];
      for (let i = 0; i < legs.length; i++) {
        const legFlights = flights.filter((f) => f.Group === i.toString());
        const legTrips = [];
        let currentTrip = [];
        legFlights.forEach((flight, index) => {
          if (index === 0 || currentTrip.length === 0) {
            currentTrip = [flight];
          } else if (
            currentTrip[currentTrip.length - 1].Destination === flight.Origin
          ) {
            currentTrip.push(flight);
          } else {
            legTrips.push(
              processFlightSegments(
                currentTrip,
                legs[i].origin,
                legs[i].destination,
              ),
            );
            currentTrip = [flight];
          }
        });
        if (currentTrip.length > 0) {
          legTrips.push(
            processFlightSegments(
              currentTrip,
              legs[i].origin,
              legs[i].destination,
            ),
          );
        }
        trip.push(...legTrips);
      }

      const pricingSolutions =
        lowFareSearchRsp['air:AirPricingSolution'] ||
        lowFareSearchRsp['air:AirPricePointList']?.['air:AirPricePoint'] ||
        [];
      const airSegments =
        lowFareSearchRsp['air:AirSegmentList']?.['air:AirSegment'] || [];

      function normalizeArray(item) {
        return Array.isArray(item) ? item : item ? [item] : [];
      }

      function getSegmentRefs(pricingInfo) {
        let refs = [];
        if (pricingInfo?.['air:FlightOptionsList']?.['air:FlightOption']) {
          const flightOptions = normalizeArray(
            pricingInfo['air:FlightOptionsList']['air:FlightOption'],
          );
          flightOptions.forEach((option) => {
            const subOptions = normalizeArray(option['air:Option']);
            subOptions.forEach((subOption) => {
              const bookingInfos = normalizeArray(subOption['air:BookingInfo']);
              let segmentPair = bookingInfos.map((bi) => bi.SegmentRef);
              if (segmentPair.length > 0) {
                refs.push(segmentPair);
              }
            });
          });
        }
        return refs;
      }

      function arraysEqual(a, b) {
        return (
          Array.isArray(a) &&
          Array.isArray(b) &&
          a.length === b.length &&
          a.every((val, index) => val === b[index])
        );
      }

      function findBookingBySegments(pricingInfo, segmentRefs) {
        let matched = [];
        if (pricingInfo?.['air:FlightOptionsList']?.['air:FlightOption']) {
          const flightOptions = normalizeArray(
            pricingInfo['air:FlightOptionsList']['air:FlightOption'],
          );
          flightOptions.forEach((option) => {
            const subOptions = normalizeArray(option['air:Option']);
            subOptions.forEach((subOption) => {
              const bookingInfos = normalizeArray(subOption['air:BookingInfo']);
              const allRefs = bookingInfos.map((bi) => bi.SegmentRef);
              if (arraysEqual(allRefs, segmentRefs)) {
                matched.push(bookingInfos);
              }
            });
          });
        }
        return matched.length > 0 ? matched[0] : null;
      }

      function extractAllOptions(pricePoint) {
        const optionsList = [];
        const flightOptions =
          pricePoint?.['air:FlightOptionsList']?.['air:FlightOption'] || [];
        const normalizedOptions = normalizeArray(flightOptions);
        normalizedOptions.forEach((flightOption) => {
          const subOptions = normalizeArray(flightOption['air:Option']);
          subOptions.forEach((option) => {
            optionsList.push(option);
          });
        });
        return optionsList;
      }

      function getSegmentDetails(segmentRefs, airSegments) {
        return segmentRefs.map((ref) => {
          const segment = airSegments.find((segment) => segment.Key === ref);
          return segment || { segmentNotFound: ref };
        });
      }

      const pricingOptions = [];

      pricingSolutions.forEach((pricePoint, index) => {
        let pricingInfos = pricePoint?.['air:AirPricingInfo'] || [];
        if (!Array.isArray(pricingInfos)) {
          pricingInfos = [pricingInfos].filter(Boolean);
        }

        let adultInfo = pricingInfos.find(
          (info) => info?.['air:PassengerType']?.Code === 'ADT',
        );
        let childInfo = pricingInfos.find(
          (info) => info?.['air:PassengerType']?.Code === 'CNN',
        );
        let infantInfo = pricingInfos.find(
          (info) => info?.['air:PassengerType']?.Code === 'INF',
        );

        if (!adultInfo && !childInfo && !infantInfo) {
          console.log(`Missing data in AirPricePoint index ${index}`);
          return;
        }

        let adultRefs = getSegmentRefs(adultInfo);
        let childRefs = getSegmentRefs(childInfo || {});
        let infantRefs = getSegmentRefs(infantInfo || {});

        let matchedSegmentPairs = adultRefs.filter(
          (adultPair) =>
            childRefs.some((childPair) => arraysEqual(adultPair, childPair)) &&
            infantRefs.some((infantPair) => arraysEqual(adultPair, infantPair)),
        );

        let combinedBookingInfos = matchedSegmentPairs.map((pair) => ({
          segmentRefs: pair,
          segmentDetails: getSegmentDetails(pair, airSegments),
          adult: findBookingBySegments(adultInfo, pair),
          child: findBookingBySegments(childInfo || {}, pair),
          infant: findBookingBySegments(infantInfo || {}, pair),
        }));

        pricingOptions.push({
          airPricePointIndex: index,
          airPricePointDetails: {
            pricingInfoDetails: pricingInfos,
            flightOptionDetails:
              pricePoint?.['air:FlightOptionsList']?.['air:FlightOption'] || [],
            airOptionDetails: extractAllOptions(pricePoint),
          },
          bookingInfos: combinedBookingInfos,
        });
      });

      res.json({
        trip: trip.length > 0 ? trip : null,
        flights: flights,
        pricingOptions: pricingOptions,
        traceId,
        lowFareSearchRsp: lowFareSearchRsp,
      });
    });
  } catch (error) {
    console.error('Multi-City Search Error:', {
      message: error.message,
      response: error.response?.data,
    });
    res.status(500).json({
      error:
        error.response?.data?.match(/<faultstring>(.*?)<\/faultstring>/)?.[1] ||
        'Failed to fetch multi-city flights',
    });
  }
});
app.post('/api/create-reservation', async (req, res) => {
  try {
    const {
      flights,
      adults,
      children,
      infants,
      pricingSolution,
      traceId,
      passengerDetails,
      airItinerary,
    } = req.body;

    // Validate required fields
    if (!flights || !pricingSolution || !passengerDetails || !airItinerary) {
      const missingFields = [];
      if (!flights) missingFields.push('flights');
      if (!pricingSolution) missingFields.push('pricingSolution');
      if (!passengerDetails) missingFields.push('passengerDetails');
      if (!airItinerary) missingFields.push('airItinerary');
      return res
        .status(400)
        .json({ error: 'Missing required fields', details: missingFields });
    }

    // Validate that passengerDetails is an array
    if (!Array.isArray(passengerDetails)) {
      return res
        .status(400)
        .json({ error: 'passengerDetails must be an array' });
    }

    // Validate that airItinerary matches flights
    if (
      !Array.isArray(airItinerary) ||
      airItinerary.length !== flights.length
    ) {
      return res.status(400).json({
        error: 'airItinerary must match flights in length and structure',
      });
    }

    // Validate at least one non-infant passenger
    const hasNonInfant = passengerDetails.some(
      (p) => p.type === 'ADT' || p.type === 'CNN',
    );
    if (!hasNonInfant) {
      return res.status(400).json({
        error: 'At least one non-infant passenger (ADT or CNN) is required',
      });
    }

    // Validate passenger types and gender
    passengerDetails.forEach((passenger, index) => {
      if (!['ADT', 'CNN', 'INF'].includes(passenger.type)) {
        throw new Error(
          `Invalid passenger type at index ${index}: ${passenger.type}. Must be ADT, CNN, or INF`,
        );
      }
      if (!['M', 'F'].includes(passenger.gender)) {
        throw new Error(
          `Invalid gender at index ${index}: ${passenger.gender}. Must be M or F`,
        );
      }
    });

    // Determine if this is a one-way or round-trip based on flight groups
    const flightGroups = [
      ...new Set(airItinerary.map((flight) => flight.Group)),
    ];
    const isRoundTrip =
      flightGroups.includes('0') && flightGroups.includes('1');
    const isOneWay = flightGroups.length === 1 && flightGroups.includes('0');

    if (!isOneWay && !isRoundTrip) {
      return res.status(400).json({
        error:
          'Invalid flight groups: Must be one-way (Group 0) or round-trip (Groups 0 and 1)',
      });
    }

    // Function to format DOB from DDMMYYYY to DDMMMYY for SSR and NameRemark
    function formatDOB(dob, index) {
      if (!/^\d{8}$/.test(dob)) {
        throw new Error(`Invalid DOB format at index ${index}: ${dob}`);
      }
      const day = dob.slice(0, 2);
      const month = dob.slice(2, 4);
      const year = dob.slice(4, 8);
      const date = new Date(`${year}-${month}-${day}`);
      if (isNaN(date.getTime())) {
        throw new Error(`Invalid DOB at index ${index}: ${dob}`);
      }
      const months = [
        'JAN',
        'FEB',
        'MAR',
        'APR',
        'MAY',
        'JUN',
        'JUL',
        'AUG',
        'SEP',
        'OCT',
        'NOV',
        'DEC',
      ];
      const formattedDOB = `${day}${months[parseInt(month) - 1]}${year.slice(
        2,
        4,
      )}`; // e.g., 12JAN23
      return formattedDOB;
    }

    // Process passengers
    const bookingTravelers = passengerDetails.map((passenger, index) => {
      if (
        !passenger.firstName ||
        !passenger.lastName ||
        !passenger.gender ||
        !passenger.phone ||
        !passenger.email ||
        !passenger.dob
      ) {
        throw new Error(`Invalid passenger data at index ${index}`);
      }

      const travelerType = passenger.type; // Use type directly: ADT, CNN, INF
      const isFirstAdult =
        passenger.type === 'ADT' &&
        index === passengerDetails.findIndex((p) => p.type === 'ADT');

      const formattedDOB = formatDOB(passenger.dob, index);

      if (travelerType === 'ADT') {
        if (
          isFirstAdult &&
          (!passenger.addressLine ||
            !passenger.city ||
            !passenger.country ||
            !passenger.state ||
            !passenger.postalCode)
        ) {
          throw new Error(
            `Invalid adult passenger data at index ${index}: Missing address fields`,
          );
        }

        return `
          <common_v52_0:BookingTraveler Gender="${
            passenger.gender
          }" TravelerType="ADT" Key="BT${index + 1}">
            <common_v52_0:BookingTravelerName Prefix="${
              isFirstAdult ? 'MS' : 'MR'
            }" First="${passenger.firstName}" Last="${
              passenger.lastName
            }" />             
            <common_v52_0:PhoneNumber Number="${
              passenger.phone
            }" Type="Mobile"/>
            <common_v52_0:Email EmailID="${passenger.email}"/>
            <common_v52_0:SSR Type="DOCS" Carrier="AI" Status="HK" FreeText="P/IN/${
              passenger.passport || 'P0000000'
            }/IN/${formattedDOB}/${passenger.gender}/10AUG25/${
              passenger.lastName
            }/${passenger.firstName}" />
            <common_v52_0:SSR Key="CTCM${index}" Type="CTCM" Status="HK" Carrier="AI" FreeText="${
              passenger.phone
            }" />
            <common_v52_0:SSR Key="CTCE${index}" Type="CTCE" Status="HK" Carrier="AI" FreeText="${passenger.email.replace(
              '@',
              '//',
            )}" />
            ${
              isFirstAdult
                ? `<common_v52_0:Address>
                    <common_v52_0:AddressName>Home</common_v52_0:AddressName>
                    <common_v52_0:Street>${passenger.addressLine}</common_v52_0:Street>
                    <common_v52_0:City>${passenger.city}</common_v52_0:City>
                    <common_v52_0:State>${passenger.state}</common_v52_0:State>
                    <common_v52_0:PostalCode>${passenger.postalCode}</common_v52_0:PostalCode>
                    <common_v52_0:Country>${passenger.country}</common_v52_0:Country>
                  </common_v52_0:Address>`
                : ''
            }
          </common_v52_0:BookingTraveler>`;
      } else if (travelerType === 'CNN') {
        if (!passenger.age) {
          throw new Error(
            `Invalid child passenger data at index ${index}: Missing age`,
          );
        }

        return `
          <common_v52_0:BookingTraveler Gender="${
            passenger.gender
          }" TravelerType="CNN" Key="BT${index + 1}">
            <common_v52_0:BookingTravelerName Prefix="MSTR" First="${
              passenger.firstName
            }" Last="${passenger.lastName}" Suffix="DOB${formattedDOB}" />
            <common_v52_0:PhoneNumber Number="${
              passenger.phone
            }" Type="Mobile"/>
            <common_v52_0:Email EmailID="${passenger.email}"/>
            <common_v52_0:SSR Type="DOCS" Carrier="AI" Status="HK" FreeText="P/IN/${
              passenger.passport || 'P0000000'
            }/IN/${formattedDOB}/${passenger.gender}/10AUG25/${
              passenger.lastName
            }/${passenger.firstName}" />
            <common_v52_0:NameRemark>
              <common_v52_0:RemarkData>P-C${
                passenger.age < 10 ? '0' + passenger.age : passenger.age
              } DOB${formattedDOB}</common_v52_0:RemarkData>
            </common_v52_0:NameRemark>
          </common_v52_0:BookingTraveler>`;
      } else {
        return `
          <common_v52_0:BookingTraveler Gender="${
            passenger.gender
          }" TravelerType="INF" Key="BT${index + 1}">
            <common_v52_0:BookingTravelerName Prefix="INF" First="${
              passenger.firstName
            }" Last="${passenger.lastName}" />
            <common_v52_0:PhoneNumber Number="${
              passenger.phone
            }" Type="Mobile"/>
            <common_v52_0:Email EmailID="${passenger.email}"/>
            <common_v52_0:SSR Type="DOCS" Carrier="AI" Status="HK" FreeText="P/IN/${
              passenger.passport || 'P0000000'
            }/IN/${formattedDOB}/${passenger.gender}/10AUG25/${
              passenger.lastName
            }/${passenger.firstName}" />
            <common_v52_0:NameRemark>
              <common_v52_0:RemarkData>${formattedDOB}</common_v52_0:RemarkData>
            </common_v52_0:NameRemark>
          </common_v52_0:BookingTraveler>`;
      }
    });

    // Function to send a reservation request
    async function sendReservationRequest(
      airSegments,
      airPricingInfos,
      pricingSolution,
      fareNote,
      HostToken,
    ) {
      const airPricingSolutionXML = `
        <air:AirPricingSolution Key="${
          pricingSolution.Key || 'APS1'
        }" TotalPrice="${pricingSolution.TotalPrice}"
          BasePrice="${pricingSolution.BasePrice}"
          ApproximateTotalPrice="${
            pricingSolution.TotalPrice
          }" ApproximateBasePrice="${pricingSolution.BasePrice}"
          Taxes="${pricingSolution.Taxes}"
          Fees="INR0"
          ApproximateTaxes="${pricingSolution.Taxes}"
          QuoteDate="${pricingSolution.QuoteDate}">
          
          ${airSegments}

          ${airPricingInfos}

          ${fareNote}
          ${HostToken}
        </air:AirPricingSolution>
      `;

      const reservationRequestXML = `<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/">
          <soapenv:Header/><soapenv:Body>
            <univ:AirCreateReservationReq xmlns:univ="http://www.travelport.com/schema/universal_v52_0" 
            xmlns:air="http://www.travelport.com/schema/air_v52_0" 
            xmlns:com="http://www.travelport.com/schema/common_v52_0" 
            xmlns:common="http://www.travelport.com/schema/common_v52_0" 
            xmlns:common_v52_0="http://www.travelport.com/schema/common_v52_0" 
            xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" AuthorizedBy="MNM" RetainReservation="Both" 
            TargetBranch="${UAPI_BRANCH_CODE}" TraceId="${traceId}" RestrictWaitlist="false">
            <common_v52_0:BillingPointOfSaleInfo OriginApplication="UAPI"/>
            ${bookingTravelers.join('')}
            <common_v52_0:ContinuityCheckOverride>true</common_v52_0:ContinuityCheckOverride>
            <common_v52_0:AgencyContactInfo>
              <common_v52_0:PhoneNumber CountryCode="91" AreaCode="080" Number="46615790" Location="BLR" Type="Agency"/>
            </common_v52_0:AgencyContactInfo>
            <common_v52_0:EmailNotification Recipients="All"/>
            <common_v52_0:FormOfPayment Type="Cash"></common_v52_0:FormOfPayment>
            ${airPricingSolutionXML}        
            <common_v52_0:ActionStatus Type="ACTIVE" TicketDate="T*" ProviderCode="1G"/>
            </univ:AirCreateReservationReq>
          </soapenv:Body>
          </soapenv:Envelope>`;

      console.log('Reservation Request XML:', reservationRequestXML);

      const response = await axios.post(UAPI_URL, reservationRequestXML, {
        headers: {
          'Content-Type': 'application/soap+xml;charset=UTF-8',
          SOAPAction:
            'http://www.travelport.com/service/air_v52_0/AirCreateReservationReq',
          Authorization: `Basic ${Buffer.from(
            `${UAPI_USERNAME}:${UAPI_PASSWORD}`,
          ).toString('base64')}`,
        },
        responseType: 'text',
      });

      console.log('Travelport API Response:', response.data);

      return new Promise((resolve, reject) => {
        parser.parseString(response.data, (err, result) => {
          if (err) {
            return reject({
              status: 500,
              error: 'Failed to parse XML response from Travelport',
              details: err.message,
            });
          }

          const body = result['SOAP:Envelope']['SOAP:Body'];

          if (!body) {
            return reject({
              status: 500,
              error: 'Invalid SOAP response: No body found',
            });
          }

          const fault = body['SOAP:Fault'];
          if (fault) {
            return reject({
              status: 400,
              error: fault.faultstring,
              details: fault.detail,
            });
          }

          const AirCreateReservationRsp =
            body['universal:AirCreateReservationRsp'];
          const reservationRsp =
            AirCreateReservationRsp['universal:UniversalRecord'];

          console.log(
            'Reservation Locator Code:',
            reservationRsp['air:AirReservation'].LocatorCode,
          );
          if (!reservationRsp) {
            return reject({
              status: 500,
              error: 'No reservation data returned from Travelport',
            });
          }

          resolve({
            reservation: reservationRsp,
            airReservationLocatorCode:
              reservationRsp['air:AirReservation'].LocatorCode,
            airPricingSolutionRef: pricingSolution.Key,
          });
        });
      });
    }

    let outboundResponse, returnResponse;

    if (isOneWay) {
      // One-Way: Use the latest combined request logic
      const segmentRefKeys = [];
      const airSegments = airItinerary
        .map((flight, index) => {
          if (!flight) {
            throw new Error(`Invalid flight data at index ${index}`);
          }
          segmentRefKeys.push(flight.Key);
          const isLastOfGroup =
            index === flights.length - 1 ||
            flights[index + 1]?.Group !== flight.Group;
          return `
          <air:AirSegment 
            Key="${flight.Key}" Group="${flight.Group || 0}" Carrier="${
              flight.Carrier
            }" FlightNumber="${flight.FlightNumber}" 
            ProviderCode="1G" Origin="${flight.Origin}" Destination="${
              flight.Destination
            }" DepartureTime="${flight.DepartureTime}" 
            ArrivalTime="${flight.ArrivalTime}" FlightTime="${
              flight.FlightTime
            }" TravelTime="${flight.FlightTime}" 
            Distance="${flight.Distance}" ClassOfService="${
              flight.ClassOfService
            }" Equipment="${flight.Equipment}" 
            ChangeOfPlane="${
              flight.ChangeOfPlane || 'false'
            }" OptionalServicesIndicator="${
              flight.OptionalServicesIndicator || 'true'
            }"
            AvailabilitySource="${
              flight.AvailabilitySource || 'S'
            }" ParticipantLevel="${flight.ParticipantLevel || 'Secure Sell'}"
            LinkAvailability="${
              flight.LinkAvailability || 'true'
            }" PolledAvailabilityOption="O and D cache or polled status used with different local status" 
            AvailabilityDisplayType="${
              flight.AvailabilityDisplayType ||
              'Fare Specific Fare Quote Unbooked'
            }" >
            
            <air:CodeshareInfo OperatingCarrier="${
              flight?.['air:CodeshareInfo']?.OperatingCarrier
            }">${flight?.['air:CodeshareInfo']?._}</air:CodeshareInfo>
            
            <air:FlightDetails 
              Key="${flight?.['air:FlightDetails']?.Key}" Origin="${
                flight?.['air:FlightDetails']?.Origin
              }" Destination="${
                flight?.['air:FlightDetails']?.Destination
              }" DepartureTime="${
                flight?.['air:FlightDetails']?.DepartureTime
              }" 
              ArrivalTime="${
                flight?.['air:FlightDetails']?.ArrivalTime
              }" FlightTime="${
                flight?.['air:FlightDetails']?.FlightTime
              }" TravelTime="${
                flight?.['air:FlightDetails']?.FlightTime
              }" Distance="${flight?.['air:FlightDetails']?.Distance}" />
            
            ${!isLastOfGroup ? '<air:Connection/>' : ''}
          </air:AirSegment>`;
        })
        .join('');

      if (
        !pricingSolution.TotalPrice ||
        !pricingSolution.BasePrice ||
        !pricingSolution.Taxes
      ) {
        throw new Error('Invalid pricing solution data');
      }

      const segmentsByGroup = airItinerary.reduce((acc, flight) => {
        if (!acc[flight.Group]) acc[flight.Group] = [];
        acc[flight.Group].push(flight.Key);
        return acc;
      }, {});

      // Normalize pricingSolution["air:AirPricingInfo"] to always be an array
      let airPricingInfosData = pricingSolution['air:AirPricingInfo'] || [];
      if (!Array.isArray(airPricingInfosData)) {
        airPricingInfosData = [airPricingInfosData].filter(Boolean);
      }

      const airPricingInfos = airPricingInfosData
        .map((info) => {
          // Validate LatestTicketingTime
          if (!info.LatestTicketingTime) {
            console.error(
              `Missing LatestTicketingTime for AirPricingInfo Key: ${info.Key}`,
            );
            throw new Error(
              `Missing LatestTicketingTime for AirPricingInfo Key: ${info.Key}`,
            );
          }

          const fareInfos = Array.isArray(info?.['air:FareInfo'])
            ? info['air:FareInfo']
            : info?.['air:FareInfo']
            ? [info['air:FareInfo']]
            : [];
          const bookingInfos = Array.isArray(info?.['air:BookingInfo'])
            ? info['air:BookingInfo']
            : info?.['air:BookingInfo']
            ? [info['air:BookingInfo']]
            : [];
          // Normalize air:TaxInfo to an array
          const taxInfos = Array.isArray(info?.['air:TaxInfo'])
            ? info['air:TaxInfo']
            : info?.['air:TaxInfo']
            ? [info['air:TaxInfo']]
            : [];

          const group =
            airItinerary.find((f) => f.Key === bookingInfos[0]?.SegmentRef)
              ?.Group || 0;
          const relevantSegmentRefs = segmentsByGroup[group] || [];

          // Handle missing fareInfo date fields with fallbacks
          const processedFareInfos = fareInfos.map((fi, i) => {
            const departureDate = fi.DepartureDate;
            if (!departureDate) {
              console.error(
                `Missing DepartureDate for FareInfo Key: ${fi.Key}, index: ${i}`,
              );
              throw new Error(
                `Missing DepartureDate for FareInfo Key: ${fi.Key}`,
              );
            }

            const effectiveDate = fi.EffectiveDate || departureDate;
            if (!fi.EffectiveDate) {
              console.warn(
                `Using DepartureDate (${departureDate}) as fallback for EffectiveDate for FareInfo Key: ${fi.Key}, index: ${i}`,
              );
            }

            const notValidBefore = fi.NotValidBefore || departureDate;
            if (!fi.NotValidBefore) {
              console.warn(
                `Using DepartureDate (${departureDate}) as fallback for NotValidBefore for FareInfo Key: ${fi.Key}, index: ${i}`,
              );
            }

            const notValidAfter = fi.NotValidAfter || departureDate;
            if (!fi.NotValidAfter) {
              console.warn(
                `Using DepartureDate (${departureDate}) as fallback for NotValidAfter for FareInfo Key: ${fi.Key}, index: ${i}`,
              );
            }

            return {
              ...fi,
              EffectiveDate: effectiveDate,
              NotValidBefore: notValidBefore,
              NotValidAfter: notValidAfter,
            };
          });

          return `
            <air:AirPricingInfo Key="${info.Key}" TotalPrice="${
              info.TotalPrice
            }" BasePrice="${info.BasePrice}"
              ApproximateTotalPrice="${
                info.TotalPrice
              }" ApproximateBasePrice="${info.BasePrice}"
              ApproximateTaxes="${info.Taxes}" Taxes="${
                info.Taxes
              }" LatestTicketingTime="${info.LatestTicketingTime}"
              PricingMethod="${
                info.PricingMethod
              }" IncludesVAT="false" ETicketability="Yes"
              PlatingCarrier="${info.PlatingCarrier}" ProviderCode="1G">    
              ${processedFareInfos
                .map(
                  (fi) => `
                <air:FareInfo Key="${fi.Key}" FareBasis="${
                  fi.FareBasis
                }" PassengerTypeCode="${fi.PassengerTypeCode}"
                  Origin="${fi.Origin}" Destination="${
                    fi.Destination
                  }" EffectiveDate="${fi.EffectiveDate}"
                  DepartureDate="${fi.DepartureDate}" Amount="${
                    fi.Amount
                  }" NegotiatedFare="${fi.NegotiatedFare}"
                  NotValidBefore="${fi.NotValidBefore}" NotValidAfter="${
                    fi.NotValidAfter
                  }" TaxAmount="${fi.TaxAmount}">            
                  <air:TicketingCode Value="${fi.FareBasis}IN"/>
                  <common_v52_0:Endorsement Value="${
                    fi?.['common_v52_0:Endorsement']?.Value || ''
                  }" />
                  <air:FareRuleKey FareInfoRef="${fi.Key}" ProviderCode="1G">${
                    fi?.['air:FareRuleKey']?._ || ''
                  }</air:FareRuleKey>
                  <air:Brand Key="${
                    fi.Key
                  }" BrandFound="false" UpSellBrandFound="false"/>
                </air:FareInfo>
              `,
                )
                .join('')}    
              ${bookingInfos
                .map((bi, i) => {
                  const segmentRef = relevantSegmentRefs.includes(bi.SegmentRef)
                    ? bi.SegmentRef
                    : relevantSegmentRefs[0];
                  if (!segmentRef) {
                    throw new Error(
                      `No valid SegmentRef for BookingInfo at index ${i}`,
                    );
                  }
                  return `
                  <air:BookingInfo BookingCode="${bi.BookingCode}" CabinClass="${bi.CabinClass}"
                    FareInfoRef="${bi.FareInfoRef}" SegmentRef="${segmentRef}"
                    HostTokenRef="${bi.HostTokenRef}" />
                `;
                })
                .join('')}    
              ${taxInfos
                .map(
                  (tax) => `
                <air:TaxInfo Category="${tax.Category}" Amount="${tax.Amount}" Key="${tax.Key}" />
              `,
                )
                .join('')}    
              <air:FareCalc>${
                info?.['air:FareCalc'] || ''
              }</air:FareCalc>           
              <air:PassengerType Code="${
                info?.['air:PassengerType'].Code
              }" Age="${info?.['air:PassengerType'].Age || ''}"
                ${
                  info?.['air:PassengerType'].Code === 'INF'
                    ? 'PricePTCOnly="true"'
                    : ''
                } 
                BookingTravelerRef="BT${
                  info?.['air:PassengerType'].Code === 'ADT'
                    ? 1
                    : info?.['air:PassengerType'].Code === 'CNN'
                    ? adults + 1
                    : adults + children + 1
                }" />
              <air:AirPricingModifiers ETicketability="Yes" FaresIndicator="AllFares" />
            </air:AirPricingInfo>
          `;
        })
        .join('');

      const fareNote =
        pricingSolution?.['air:FareNote']
          ?.map(
            (fn) => `
          <air:FareNote Key="${fn.Key}">${fn._}</air:FareNote>`,
          )
          .join('') || '';

      // Normalize pricingSolution["common_v52_0:HostToken"] to always be an array
      let hostTokens = pricingSolution['common_v52_0:HostToken'] || [];
      if (!Array.isArray(hostTokens)) {
        hostTokens = [hostTokens].filter(Boolean);
      }

      const HostToken =
        hostTokens
          .map(
            (ht) => `
         <common_v52_0:HostToken Key="${ht.Key}">${ht._}</common_v52_0:HostToken>
      `,
          )
          .join('') || '';

      outboundResponse = await sendReservationRequest(
        airSegments,
        airPricingInfos,
        pricingSolution,
        fareNote,
        HostToken,
      );
      res.status(200).json({
        ...outboundResponse,
        tripType: 'one-way',
      });
    } else {
      // Round-Trip: Split into outbound and return and send two requests
      const outboundItinerary = airItinerary.filter(
        (flight) => flight.Group === '0',
      );
      const returnItinerary = airItinerary.filter(
        (flight) => flight.Group === '1',
      );

      // Normalize pricingSolution["air:AirPricingInfo"] to always be an array
      let airPricingInfosData = pricingSolution['air:AirPricingInfo'] || [];
      if (!Array.isArray(airPricingInfosData)) {
        airPricingInfosData = [airPricingInfosData].filter(Boolean);
      }

      const outboundPricingInfos = airPricingInfosData.filter((info) => {
        const origin =
          info['air:FareInfo']?.Origin || info['air:FareInfo'][0]?.Origin;
        return outboundItinerary.some((flight) => flight.Origin === origin);
      });
      const returnPricingInfos = airPricingInfosData.filter((info) => {
        const origin =
          info['air:FareInfo']?.Origin || info['air:FareInfo'][0]?.Origin;
        return returnItinerary.some((flight) => flight.Origin === origin);
      });

      const outboundSegmentRefKeys = [];
      const returnSegmentRefKeys = [];

      const outboundAirSegments = outboundItinerary
        .map((flight, index) => {
          if (!flight) {
            throw new Error(`Invalid outbound flight data at index ${index}`);
          }
          outboundSegmentRefKeys.push(flight.Key);
          const isLastOfGroup = index === outboundItinerary.length - 1;
          return `
          <air:AirSegment 
            Key="${flight.Key}" Group="${flight.Group}" Carrier="${
              flight.Carrier
            }" FlightNumber="${flight.FlightNumber}" 
            ProviderCode="1G" Origin="${flight.Origin}" Destination="${
              flight.Destination
            }" DepartureTime="${flight.DepartureTime}" 
            ArrivalTime="${flight.ArrivalTime}" FlightTime="${
              flight.FlightTime
            }" TravelTime="${flight.FlightTime}" 
            Distance="${flight.Distance}" ClassOfService="${
              flight.ClassOfService
            }" Equipment="${flight.Equipment}" 
            ChangeOfPlane="${
              flight.ChangeOfPlane || 'false'
            }" OptionalServicesIndicator="${
              flight.OptionalServicesIndicator || 'true'
            }"
            AvailabilitySource="${
              flight.AvailabilitySource || 'S'
            }" ParticipantLevel="${flight.ParticipantLevel || 'Secure Sell'}"
            LinkAvailability="${
              flight.LinkAvailability || 'true'
            }" PolledAvailabilityOption="O and D cache or polled status used with different local status" 
            AvailabilityDisplayType="${
              flight.AvailabilityDisplayType ||
              'Fare Specific Fare Quote Unbooked'
            }" >
            
            <air:CodeshareInfo OperatingCarrier="${
              flight?.['air:CodeshareInfo']?.OperatingCarrier
            }">${flight?.['air:CodeshareInfo']?._}</air:CodeshareInfo>
            
            <air:FlightDetails 
              Key="${flight?.['air:FlightDetails']?.Key}" Origin="${
                flight?.['air:FlightDetails']?.Origin
              }" Destination="${
                flight?.['air:FlightDetails']?.Destination
              }" DepartureTime="${
                flight?.['air:FlightDetails']?.DepartureTime
              }" 
              ArrivalTime="${
                flight?.['air:FlightDetails']?.ArrivalTime
              }" FlightTime="${
                flight?.['air:FlightDetails']?.FlightTime
              }" TravelTime="${
                flight?.['air:FlightDetails']?.FlightTime
              }" Distance="${flight?.['air:FlightDetails']?.Distance}" />
            
            ${!isLastOfGroup ? '<air:Connection/>' : ''}
          </air:AirSegment>`;
        })
        .join('');

      const returnAirSegments = returnItinerary
        .map((flight, index) => {
          if (!flight) {
            throw new Error(`Invalid return flight data at index ${index}`);
          }
          returnSegmentRefKeys.push(flight.Key);
          const isLastOfGroup = index === returnItinerary.length - 1;
          return `
          <air:AirSegment 
            Key="${flight.Key}" Group="${flight.Group}" Carrier="${
              flight.Carrier
            }" FlightNumber="${flight.FlightNumber}" 
            ProviderCode="1G" Origin="${flight.Origin}" Destination="${
              flight.Destination
            }" DepartureTime="${flight.DepartureTime}" 
            ArrivalTime="${flight.ArrivalTime}" FlightTime="${
              flight.FlightTime
            }" TravelTime="${flight.FlightTime}" 
            Distance="${flight.Distance}" ClassOfService="${
              flight.ClassOfService
            }" Equipment="${flight.Equipment}" 
            ChangeOfPlane="${
              flight.ChangeOfPlane || 'false'
            }" OptionalServicesIndicator="${
              flight.OptionalServicesIndicator || 'true'
            }"
            AvailabilitySource="${
              flight.AvailabilitySource || 'S'
            }" ParticipantLevel="${flight.ParticipantLevel || 'Secure Sell'}"
            LinkAvailability="${
              flight.LinkAvailability || 'true'
            }" PolledAvailabilityOption="O and D cache or polled status used with different local status" 
            AvailabilityDisplayType="${
              flight.AvailabilityDisplayType ||
              'Fare Specific Fare Quote Unbooked'
            }" >
            
            <air:CodeshareInfo OperatingCarrier="${
              flight?.['air:CodeshareInfo']?.OperatingCarrier
            }">${flight?.['air:CodeshareInfo']?._}</air:CodeshareInfo>
            
            <air:FlightDetails 
              Key="${flight?.['air:FlightDetails']?.Key}" Origin="${
                flight?.['air:FlightDetails']?.Origin
              }" Destination="${
                flight?.['air:FlightDetails']?.Destination
              }" DepartureTime="${
                flight?.['air:FlightDetails']?.DepartureTime
              }" 
              ArrivalTime="${
                flight?.['air:FlightDetails']?.ArrivalTime
              }" FlightTime="${
                flight?.['air:FlightDetails']?.FlightTime
              }" TravelTime="${
                flight?.['air:FlightDetails']?.FlightTime
              }" Distance="${flight?.['air:FlightDetails']?.Distance}" />
            
            ${!isLastOfGroup ? '<air:Connection/>' : ''}
          </air:AirSegment>`;
        })
        .join('');

      if (
        !pricingSolution.TotalPrice ||
        !pricingSolution.BasePrice ||
        !pricingSolution.Taxes
      ) {
        throw new Error('Invalid pricing solution data');
      }

      const outboundAirPricingInfos = outboundPricingInfos
        .map((info) => {
          // Validate LatestTicketingTime
          if (!info.LatestTicketingTime) {
            console.error(
              `Missing LatestTicketingTime for AirPricingInfo Key: ${info.Key}`,
            );
            throw new Error(
              `Missing LatestTicketingTime for AirPricingInfo Key: ${info.Key}`,
            );
          }

          const fareInfos = Array.isArray(info?.['air:FareInfo'])
            ? info['air:FareInfo']
            : info?.['air:FareInfo']
            ? [info['air:FareInfo']]
            : [];
          const bookingInfos = Array.isArray(info?.['air:BookingInfo'])
            ? info['air:BookingInfo']
            : info?.['air:BookingInfo']
            ? [info['air:BookingInfo']]
            : [];
          // Normalize air:TaxInfo to an array
          const taxInfos = Array.isArray(info?.['air:TaxInfo'])
            ? info['air:TaxInfo']
            : info?.['air:TaxInfo']
            ? [info['air:TaxInfo']]
            : [];

          // Handle missing fareInfo date fields with fallbacks
          const processedFareInfos = fareInfos.map((fi, i) => {
            const departureDate = fi.DepartureDate;
            if (!departureDate) {
              console.error(
                `Missing DepartureDate for FareInfo Key: ${fi.Key}, index: ${i}`,
              );
              throw new Error(
                `Missing DepartureDate for FareInfo Key: ${fi.Key}`,
              );
            }

            const effectiveDate = fi.EffectiveDate || departureDate;
            if (!fi.EffectiveDate) {
              console.warn(
                `Using DepartureDate (${departureDate}) as fallback for EffectiveDate for FareInfo Key: ${fi.Key}, index: ${i}`,
              );
            }

            const notValidBefore = fi.NotValidBefore || departureDate;
            if (!fi.NotValidBefore) {
              console.warn(
                `Using DepartureDate (${departureDate}) as fallback for NotValidBefore for FareInfo Key: ${fi.Key}, index: ${i}`,
              );
            }

            const notValidAfter = fi.NotValidAfter || departureDate;
            if (!fi.NotValidAfter) {
              console.warn(
                `Using DepartureDate (${departureDate}) as fallback for NotValidAfter for FareInfo Key: ${fi.Key}, index: ${i}`,
              );
            }

            return {
              ...fi,
              EffectiveDate: effectiveDate,
              NotValidBefore: notValidBefore,
              NotValidAfter: notValidAfter,
            };
          });

          return `
      <air:AirPricingInfo Key="${info.Key}" TotalPrice="${
        info.TotalPrice
      }" BasePrice="${info.BasePrice}"
        ApproximateTotalPrice="${info.TotalPrice}" ApproximateBasePrice="${
          info.BasePrice
        }"
        ApproximateTaxes="${info.Taxes}" Taxes="${
          info.Taxes
        }" LatestTicketingTime="${info.LatestTicketingTime}"
        PricingMethod="${
          info.PricingMethod
        }" IncludesVAT="false" ETicketability="Yes"
        PlatingCarrier="${info.PlatingCarrier}" ProviderCode="1G">    
        ${processedFareInfos
          .map(
            (fi) => `
          <air:FareInfo Key="${fi.Key}" FareBasis="${
            fi.FareBasis
          }" PassengerTypeCode="${fi.PassengerTypeCode}"
            Origin="${fi.Origin}" Destination="${
              fi.Destination
            }" EffectiveDate="${fi.EffectiveDate}"
            DepartureDate="${fi.DepartureDate}" Amount="${
              fi.Amount
            }" NegotiatedFare="${fi.NegotiatedFare}"
            NotValidBefore="${fi.NotValidBefore}" NotValidAfter="${
              fi.NotValidAfter
            }" TaxAmount="${fi.TaxAmount}">            
            <air:TicketingCode Value="${fi.FareBasis}IN"/>
            <common_v52_0:Endorsement Value="${
              fi?.['common_v52_0:Endorsement']?.Value || ''
            }" />
            <air:FareRuleKey FareInfoRef="${fi.Key}" ProviderCode="1G">${
              fi?.['air:FareRuleKey']?._ || ''
            }</air:FareRuleKey>
            <air:Brand Key="${
              fi.Key
            }" BrandFound="false" UpSellBrandFound="false"/>
          </air:FareInfo>
        `,
          )
          .join('')}    
        ${bookingInfos
          .map((bi, i) => {
            const segmentRef = outboundSegmentRefKeys.includes(bi.SegmentRef)
              ? bi.SegmentRef
              : outboundSegmentRefKeys[0];
            if (!segmentRef) {
              throw new Error(
                `No valid SegmentRef for BookingInfo at index ${i}`,
              );
            }
            return `
            <air:BookingInfo BookingCode="${bi.BookingCode}" CabinClass="${bi.CabinClass}"
              FareInfoRef="${bi.FareInfoRef}" SegmentRef="${segmentRef}"
              HostTokenRef="${bi.HostTokenRef}" />
          `;
          })
          .join('')}    
        ${taxInfos
          .map(
            (tax) => `
          <air:TaxInfo Category="${tax.Category}" Amount="${tax.Amount}" Key="${tax.Key}" />
        `,
          )
          .join('')}    
        <air:FareCalc>${info?.['air:FareCalc'] || ''}</air:FareCalc>           
        <air:PassengerType Code="${info?.['air:PassengerType'].Code}" Age="${
          info?.['air:PassengerType'].Age || ''
        }"
          ${
            info?.['air:PassengerType'].Code === 'INF'
              ? 'PricePTCOnly="true"'
              : ''
          } 
          BookingTravelerRef="BT${
            info?.['air:PassengerType'].Code === 'ADT'
              ? 1
              : info?.['air:PassengerType'].Code === 'CNN'
              ? adults + 1
              : adults + children + 1
          }" />
        <air:AirPricingModifiers ETicketability="Yes" FaresIndicator="AllFares" />
      </air:AirPricingInfo>
    `;
        })
        .join('');

      const returnAirPricingInfos = returnPricingInfos
        .map((info) => {
          // Validate LatestTicketingTime
          if (!info.LatestTicketingTime) {
            console.error(
              `Missing LatestTicketingTime for AirPricingInfo Key: ${info.Key}`,
            );
            throw new Error(
              `Missing LatestTicketingTime for AirPricingInfo Key: ${info.Key}`,
            );
          }

          const fareInfos = Array.isArray(info?.['air:FareInfo'])
            ? info['air:FareInfo']
            : info?.['air:FareInfo']
            ? [info['air:FareInfo']]
            : [];
          const bookingInfos = Array.isArray(info?.['air:BookingInfo'])
            ? info['air:BookingInfo']
            : info?.['air:BookingInfo']
            ? [info['air:BookingInfo']]
            : [];
          // Normalize air:TaxInfo to an array
          const taxInfos = Array.isArray(info?.['air:TaxInfo'])
            ? info['air:TaxInfo']
            : info?.['air:TaxInfo']
            ? [info['air:TaxInfo']]
            : [];

          // Handle missing fareInfo date fields with fallbacks
          const processedFareInfos = fareInfos.map((fi, i) => {
            const departureDate = fi.DepartureDate;
            if (!departureDate) {
              console.error(
                `Missing DepartureDate for FareInfo Key: ${fi.Key}, index: ${i}`,
              );
              throw new Error(
                `Missing DepartureDate for FareInfo Key: ${fi.Key}`,
              );
            }

            const effectiveDate = fi.EffectiveDate || departureDate;
            if (!fi.EffectiveDate) {
              console.warn(
                `Using DepartureDate (${departureDate}) as fallback for EffectiveDate for FareInfo Key: ${fi.Key}, index: ${i}`,
              );
            }

            const notValidBefore = fi.NotValidBefore || departureDate;
            if (!fi.NotValidBefore) {
              console.warn(
                `Using DepartureDate (${departureDate}) as fallback for NotValidBefore for FareInfo Key: ${fi.Key}, index: ${i}`,
              );
            }

            const notValidAfter = fi.NotValidAfter || departureDate;
            if (!fi.NotValidAfter) {
              console.warn(
                `Using DepartureDate (${departureDate}) as fallback for NotValidAfter for FareInfo Key: ${fi.Key}, index: ${i}`,
              );
            }

            return {
              ...fi,
              EffectiveDate: effectiveDate,
              NotValidBefore: notValidBefore,
              NotValidAfter: notValidAfter,
            };
          });

          return `
          <air:AirPricingInfo Key="${info.Key}" TotalPrice="${
            info.TotalPrice
          }" BasePrice="${info.BasePrice}"
            ApproximateTotalPrice="${info.TotalPrice}" ApproximateBasePrice="${
              info.BasePrice
            }"
            ApproximateTaxes="${info.Taxes}" Taxes="${
              info.Taxes
            }" LatestTicketingTime="${info.LatestTicketingTime}"
            PricingMethod="${
              info.PricingMethod
            }" IncludesVAT="false" ETicketability="Yes"
            PlatingCarrier="${info.PlatingCarrier}" ProviderCode="1G">    
            ${processedFareInfos
              .map(
                (fi) => `
              <air:FareInfo Key="${fi.Key}" FareBasis="${
                fi.FareBasis
              }" PassengerTypeCode="${fi.PassengerTypeCode}"
                Origin="${fi.Origin}" Destination="${
                  fi.Destination
                }" EffectiveDate="${fi.EffectiveDate}"
                DepartureDate="${fi.DepartureDate}" Amount="${
                  fi.Amount
                }" NegotiatedFare="${fi.NegotiatedFare}"
                NotValidBefore="${fi.NotValidBefore}" NotValidAfter="${
                  fi.NotValidAfter
                }" TaxAmount="${fi.TaxAmount}">            
                <air:TicketingCode Value="${fi.FareBasis}IN"/>
                <common_v52_0:Endorsement Value="${
                  fi?.['common_v52_0:Endorsement']?.Value || ''
                }" />
                <air:FareRuleKey FareInfoRef="${fi.Key}" ProviderCode="1G">${
                  fi?.['air:FareRuleKey']?._ || ''
                }</air:FareRuleKey>
                <air:Brand Key="${
                  fi.Key
                }" BrandFound="false" UpSellBrandFound="false"/>
              </air:FareInfo>
            `,
              )
              .join('')}    
            ${bookingInfos
              .map((bi, i) => {
                const segmentRef = returnSegmentRefKeys.includes(bi.SegmentRef)
                  ? bi.SegmentRef
                  : returnSegmentRefKeys[0];
                if (!segmentRef) {
                  throw new Error(
                    `No valid SegmentRef for BookingInfo at index ${i}`,
                  );
                }
                return `
                <air:BookingInfo BookingCode="${bi.BookingCode}" CabinClass="${bi.CabinClass}"
                  FareInfoRef="${bi.FareInfoRef}" SegmentRef="${segmentRef}"
                  HostTokenRef="${bi.HostTokenRef}" />
              `;
              })
              .join('')}    
            ${taxInfos
              .map(
                (tax) => `
              <air:TaxInfo Category="${tax.Category}" Amount="${tax.Amount}" Key="${tax.Key}" />
            `,
              )
              .join('')}    
            <air:FareCalc>${
              info?.['air:FareCalc'] || ''
            }</air:FareCalc>           
            <air:PassengerType Code="${
              info?.['air:PassengerType'].Code
            }" Age="${info?.['air:PassengerType'].Age || ''}"
              ${
                info?.['air:PassengerType'].Code === 'INF'
                  ? 'PricePTCOnly="true"'
                  : ''
              } 
              BookingTravelerRef="BT${
                info?.['air:PassengerType'].Code === 'ADT'
                  ? 1
                  : info?.['air:PassengerType'].Code === 'CNN'
                  ? adults + 1
                  : adults + children + 1
              }" />
            <air:AirPricingModifiers ETicketability="Yes" FaresIndicator="AllFares" />
          </air:AirPricingInfo>
        `;
        })
        .join('');

      // Calculate pricingSolution for outbound and return
      const outboundPricingSolution = {
        ...pricingSolution,
        TotalPrice: outboundPricingInfos
          .reduce(
            (sum, info) => sum + parseFloat(info.TotalPrice.replace('INR', '')),
            0,
          )
          .toString(),
        BasePrice: outboundPricingInfos
          .reduce(
            (sum, info) =>
              sum + parseFloat(info.BasePrice.replace(/[^0-9.]/g, '')),
            0,
          )
          .toString(),
        Taxes: outboundPricingInfos
          .reduce(
            (sum, info) => sum + parseFloat(info.Taxes.replace('INR', '')),
            0,
          )
          .toString(),
        'air:AirPricingInfo': outboundPricingInfos,
      };
      const returnPricingSolution = {
        ...pricingSolution,
        TotalPrice: returnPricingInfos
          .reduce(
            (sum, info) => sum + parseFloat(info.TotalPrice.replace('INR', '')),
            0,
          )
          .toString(),
        BasePrice: returnPricingInfos
          .reduce(
            (sum, info) =>
              sum + parseFloat(info.BasePrice.replace(/[^0-9.]/g, '')),
            0,
          )
          .toString(),
        Taxes: returnPricingInfos
          .reduce(
            (sum, info) => sum + parseFloat(info.Taxes.replace('INR', '')),
            0,
          )
          .toString(),
        'air:AirPricingInfo': returnPricingInfos,
      };

      const outboundFareNote =
        pricingSolution?.['air:FareNote']
          ?.filter((fn) => outboundPricingInfos.some((pi) => pi.Key === fn.Key))
          .map(
            (fn) => `
          <air:FareNote Key="${fn.Key}">${fn._}</air:FareNote>`,
          )
          .join('') || '';
      const returnFareNote =
        pricingSolution?.['air:FareNote']
          ?.filter((fn) => returnPricingInfos.some((pi) => pi.Key === fn.Key))
          .map(
            (fn) => `
          <air:FareNote Key="${fn.Key}">${fn._}</air:FareNote>`,
          )
          .join('') || '';

      // Normalize pricingSolution["common_v52_0:HostToken"] to always be an array for outbound
      let hostTokensOutbound = pricingSolution['common_v52_0:HostToken'] || [];
      if (!Array.isArray(hostTokensOutbound)) {
        hostTokensOutbound = [hostTokensOutbound].filter(Boolean);
      }
      const outboundHostToken =
        hostTokensOutbound
          .filter((ht) => outboundPricingInfos.some((pi) => pi.Key === ht.Key))
          .map(
            (ht) => `
         <common_v52_0:HostToken Key="${ht.Key}">${ht._}</common_v52_0:HostToken>
      `,
          )
          .join('') || '';

      // Normalize pricingSolution["common_v52_0:HostToken"] to always be an array for return
      let hostTokensReturn = pricingSolution['common_v52_0:HostToken'] || [];
      if (!Array.isArray(hostTokensReturn)) {
        hostTokensReturn = [hostTokensReturn].filter(Boolean);
      }
      const returnHostToken =
        hostTokensReturn
          .filter((ht) => returnPricingInfos.some((pi) => pi.Key === ht.Key))
          .map(
            (ht) => `
         <common_v52_0:HostToken Key="${ht.Key}">${ht._}</common_v52_0:HostToken>
      `,
          )
          .join('') || '';

      // Send outbound reservation
      outboundResponse = await sendReservationRequest(
        outboundAirSegments,
        outboundAirPricingInfos,
        outboundPricingSolution,
        outboundFareNote,
        outboundHostToken,
      );

      // Send return reservation
      returnResponse = await sendReservationRequest(
        returnAirSegments,
        returnAirPricingInfos,
        returnPricingSolution,
        returnFareNote,
        returnHostToken,
      );

      res.status(200).json({
        outbound: outboundResponse,
        return: returnResponse,
        tripType: 'round-trip',
      });
    }
  } catch (error) {
    const status = error.status || error.response?.status || 500;
    const errorDetails =
      error.message || error.response?.data || 'Unknown error';
    console.error('Error in create-reservation:', {
      message: error.message,
      stack: error.stack,
      details: error.response?.data,
      status,
    });
    res
      .status(status)
      .json({ error: 'Reservation creation failed', details: errorDetails });
  }
});
app.post('/api/seat-map', async (req, res) => {
  try {
    const { segment, bookingTraveler, traceId } = req.body;

    if (!segment || !bookingTraveler || !traceId) {
      const missingFields = [];
      if (!segment) missingFields.push('segment');
      if (!bookingTraveler) missingFields.push('bookingTraveler');
      if (!traceId) missingFields.push('traceId');

      logError('Missing required fields in request body', { missingFields });
      return res
        .status(400)
        .json({ error: 'Missing required fields', details: missingFields });
    }

    logInfo('Received seat map request', { traceId });

    const travelersXml = bookingTraveler
      .map((traveler) => {
        return `
        <SearchTraveler xmlns="http://www.travelport.com/schema/air_v52_0" Code="${traveler.TravelerType}" Key="${traveler.Key}">
          <Name xmlns="http://www.travelport.com/schema/common_v52_0" First="${traveler?.['common_v52_0:BookingTravelerName']?.First}" 
          Last="${traveler?.['common_v52_0:BookingTravelerName']?.Last}" Prefix="${traveler?.['common_v52_0:BookingTravelerName']?.Prefix}" />
        </SearchTraveler>
      `;
      })
      .join('');

    const seatMapReqXML = `
      <soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/"
                        xmlns:air="http://www.travelport.com/schema/air_v52_0"
                        xmlns:com="http://www.travelport.com/schema/common_v52_0">
        <soapenv:Header/>
        <soapenv:Body>
          <air:SeatMapReq TraceId="${traceId}" AuthorizedBy="user" TargetBranch="${UAPI_BRANCH_CODE}" 
                          ReturnSeatPricing="true" ReturnBrandingInfo="true">
            <com:BillingPointOfSaleInfo OriginApplication="UAPI"/>
            <air:AirSegment Key="${segment.Key}" Group="${segment.Group}" Carrier="${segment.Carrier}" 
                            CabinClass="${segment.CabinClass}" FlightNumber="${segment.FlightNumber}" 
                            ProviderCode="1G" Origin="${segment.Origin}" Destination="${segment.Destination}" 
                            DepartureTime="${segment.DepartureTime}" ArrivalTime="${segment.ArrivalTime}" 
                            ClassOfService="${segment.ClassOfService}" ETicketability="true" Equipment="${segment.Equipment}" 
                            Status="${segment.Status}" ChangeOfPlane="${segment.ChangeOfPlane}" 
                            GuaranteedPaymentCarrier="${segment.GuaranteedPaymentCarrier}" ProviderReservationInfoRef="${segment.ProviderReservationInfoRef}" 
                            TravelOrder="${segment.TravelOrder}" ProviderSegmentOrder="${segment.ProviderSegmentOrder}" 
                            OptionalServicesIndicator="true" ElStat="A">
            </air:AirSegment>
            ${travelersXml}
          </air:SeatMapReq>
        </soapenv:Body>
      </soapenv:Envelope>
    `;

    console.log(seatMapReqXML);

    const response = await axios.post(UAPI_URL, seatMapReqXML, {
      headers: {
        'Content-Type': 'text/xml;charset=UTF-8',
        SOAPAction: 'http://www.travelport.com/service/air_v52_0/AirSeatMapReq',
        Authorization: `Basic ${Buffer.from(
          `${UAPI_USERNAME}:${UAPI_PASSWORD}`,
        ).toString('base64')}`,
      },
      responseType: 'text',
    });

    console.log(response.data);
    parser.parseString(response.data, (err, result) => {
      if (err) {
        logError('Failed to parse Travelport XML response', {
          error: err.message,
          response: response.data,
        });
        return res
          .status(500)
          .json({
            error: 'Failed to parse XML response from Travelport',
            details: err.message,
          });
      }

      const body = result['SOAP:Envelope']['SOAP:Body'];
      if (!body) {
        logError('No SOAP body in response', { response: result });
        return res
          .status(500)
          .json({ error: 'Invalid SOAP response: No body found' });
      }

      console.log(body);
      const fault = body['SOAP:Fault'];
      if (fault) {
        logError('Travelport API returned a fault', {
          faultCode: fault.faultcode,
          faultString: fault.faultstring,
          details: fault.detail,
        });
        return res
          .status(400)
          .json({ error: fault.faultstring, details: fault.detail });
      }

      const SeatMapRsp = body?.['air:SeatMapRsp'];

      console.log(SeatMapRsp);

      if (!SeatMapRsp) {
        logError('No Seat Map Data in response', { body });
        return res
          .status(500)
          .json({ error: 'No Seat Map data returned from Travelport' });
      }
      res.status(200).json({ SeatMapRsp: SeatMapRsp });
    });
  } catch (error) {
    const status = error.response?.status || 500;
    const errorData = error.response?.data || error.message;
    logError('Seat map request failed', {
      status,
      error: errorData,
      stack: error.stack,
    });
    res
      .status(status)
      .json({ error: 'Seat map request failed', details: errorData });
  }
});
app.post('/api/baggage-meals', async (req, res) => {
  try {
    const {
      segment,
      bookingTraveler,
      traceId,
      UniversalLocatorCode, // Optional: Include if tied to an existing booking
    } = req.body;

    // Validate required fields
    if (!segment || !bookingTraveler || !traceId) {
      const missingFields = [];
      if (!segment) missingFields.push('segment');
      if (!bookingTraveler) missingFields.push('bookingTraveler');
      if (!traceId) missingFields.push('traceId');

      logError('Missing required fields in request body', { missingFields });
      return res
        .status(400)
        .json({ error: 'Missing required fields', details: missingFields });
    }

    // Check OptionalServicesIndicator
    if (segment.OptionalServicesIndicator !== 'true') {
      logInfo('Optional services not supported for segment', { segmentKey: segment.Key, traceId });
      return res.status(200).json({
        airMerchandisingOfferAvailabilityRsp: {
          message: 'No optional services available for this segment',
          services: [],
        },
      });
    }

    logInfo('Received traceId request', { traceId });
    console.log('Baggage-meals request payload:', req.body);

    // Filter out INF passengers
    const validTravelers = bookingTraveler.filter(
      (traveler) => traveler.TravelerType !== 'INF'
    );

    if (!validTravelers.length) {
      logError('No valid travelers (ADT/CNN) for baggage-meals request', { traceId });
      return res
        .status(400)
        .json({ error: 'No valid travelers (ADT/CNN) provided' });
    }

    // Generate travelers XML
    const travelersXml = validTravelers
      .map((traveler) => {
        const name = traveler['common_v52_0:BookingTravelerName'] || {};
        return `<air:SearchTraveler Code="${traveler.TravelerType}" Key="${traveler.Key}">
          <com:Name First="${name.First || ''}" Last="${name.Last || ''}" 
            Prefix="${name.Prefix || ''}" />
        </air:SearchTraveler>`;
      })
      .join('');

    // Construct SOAP request
    const merchandisingOfferReqXML = `
    <soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/"
                      xmlns:air="http://www.travelport.com/schema/air_v52_0"
                      xmlns:com="http://www.travelport.com/schema/common_v52_0"
                      xmlns:universal="http://www.travelport.com/schema/universal_v52_0">
      <soapenv:Header/>
      <soapenv:Body>
        <air:AirMerchandisingOfferAvailabilityReq TargetBranch="${UAPI_BRANCH_CODE}" AuthorizedBy="MNM" TraceId="${traceId}">
          <com:BillingPointOfSaleInfo OriginApplication="UAPI" />
          <air:AirSolution>
            ${travelersXml}
            <air:AirSegment Key="${segment.Key}" Group="${segment.Group}" Carrier="${segment.Carrier}"
                CabinClass="${segment.CabinClass}" FlightNumber="${segment.FlightNumber}"
                ProviderCode="${segment.ProviderCode || '1G'}" Origin="${segment.Origin}" Destination="${segment.Destination}"
                DepartureTime="${segment.DepartureTime}" ArrivalTime="${segment.ArrivalTime}"
                ClassOfService="${segment.ClassOfService}" ETicketability="${segment.ETicketability || 'Yes'}"
                Equipment="${segment.Equipment}" Status="${segment.Status}"
                ChangeOfPlane="${segment.ChangeOfPlane}" GuaranteedPaymentCarrier="${segment.GuaranteedPaymentCarrier}"
                ProviderReservationInfoRef="${segment.ProviderReservationInfoRef}"
                TravelOrder="${segment.TravelOrder}" ProviderSegmentOrder="${segment.ProviderSegmentOrder}"
                OptionalServicesIndicator="${segment.OptionalServicesIndicator}">
            </air:AirSegment>
          </air:AirSolution>
        </air:AirMerchandisingOfferAvailabilityReq>
      </soapenv:Body>
    </soapenv:Envelope>
    `;

    console.log('Sending SOAP request:', merchandisingOfferReqXML);

    const response = await axios.post(UAPI_URL, merchandisingOfferReqXML, {
      headers: {
        'Content-Type': 'application/soap+xml;charset=UTF-8',
        SOAPAction: 'http://www.travelport.com/service/air_v52_0/AirMerchandisingOfferReq',
        Authorization: `Basic ${Buffer.from(
          `${UAPI_USERNAME}:${UAPI_PASSWORD}`,
        ).toString('base64')}`,
      },
      responseType: 'text',
    });

    console.log('SOAP response received:', response.data);

    parser.parseString(response.data, (err, result) => {
      if (err) {
        logError('Failed to parse Travelport XML response', {
          error: err.message,
          response: response.data,
          traceId,
        });
        return res
          .status(500)
          .json({
            error: 'Failed to parse XML response from Travelport',
            details: err.message,
          });
      }

      console.log('Parsed XML response:', JSON.stringify(result, null, 2));

      const body = result['SOAP:Envelope']['SOAP:Body'];
      if (!body) {
        logError('No SOAP body in response', { response: result, traceId });
        return res
          .status(500)
          .json({ error: 'Invalid SOAP response: No body found' });
      }

      const fault = body['SOAP:Fault'];
      if (fault) {
        logError('Travelport API returned a fault', {
          faultCode: fault.faultcode,
          faultString: fault.faultstring,
          details: fault.detail,
          traceId,
        });
        return res
          .status(400)
          .json({ error: fault.faultstring, details: fault.detail });
      }

      const airMerchandisingOfferAvailabilityRsp =
        body['air:AirMerchandisingOfferAvailabilityRsp'];

      if (!airMerchandisingOfferAvailabilityRsp) {
        logError('No airMerchandisingOfferAvailabilityRsp Data in response', {
          body,
          traceId,
        });
        return res
          .status(200) // Use 200 to allow frontend to handle empty response
          .json({
            airMerchandisingOfferAvailabilityRsp: {
              message: 'No baggage or meal options available',
              services: [],
            },
          });
      }

      const responseData = {
        airMerchandisingOfferAvailabilityRsp,
      };
      console.log(
        'Final response being sent to client:',
        JSON.stringify(responseData, null, 2),
      );
      res.status(200).json(responseData);
    });
  } catch (error) {
    const status = error.response?.status || 500;
    const errorData = error.response?.data || error.message;
    console.error('Error in baggage-meals endpoint:', error);
    logError('Baggage-meals request failed', {
      status,
      error: errorData,
      stack: error.stack,
      traceId: req.body.traceId,
    });
    res
      .status(status)
      .json({ error: 'Baggage-meals request failed', details: errorData });
  }
});
const escapeXML = (str) => {
  if (!str || typeof str !== 'string') return str;
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
};
// API endpoint for fulfilling ancillary services
app.post('/api/fulfill-ancillary-services', async (req, res) => {
  try {
    const {
      universalLocatorCode,
      carrierLocatorCode,
      carrierCode,
      providerLocatorCode,
      segment,
      bookingTraveler,
      optionalServices,
      traceId,
      selectedSeats
    } = req.body;

    // Input validation
    const missingFields = [];
    if (!universalLocatorCode) missingFields.push('universalLocatorCode');
    if (!traceId) missingFields.push('traceId');
    if (!segment) missingFields.push('segment');
    if (!bookingTraveler) missingFields.push('bookingTraveler');
    if (!optionalServices) missingFields.push('optionalServices');
    if (!selectedSeats) missingFields.push('selectedSeats');
    if (missingFields.length > 0) {
      logError('Missing required fields in request body', { missingFields });
      return res.status(400).json({
        error: 'Missing required fields',
        details: missingFields,
      });
    }

    // Validate traveler prefixes and fix INF prefix
    bookingTraveler.forEach(traveler => {
      if (traveler.TravelerType === 'INF' && traveler?.['common_v52_0:BookingTravelerName']?.Prefix === 'INF') {
        traveler['common_v52_0:BookingTravelerName'].Prefix = '';
        logInfo('Corrected INF traveler prefix to empty', { travelerKey: traveler.Key });
      }
    });

    // Validate seat numbers in selectedSeats
    selectedSeats.forEach(seat => {
      if (seat.seatNumber && !/^\d+-[A-Z]$/.test(seat.seatNumber)) {
        logError('Invalid seat number format', { seatNumber: seat.seatNumber });
        throw new Error(`Invalid seat number format: ${seat.seatNumber}`);
      }
    });

    logInfo('Received ancillary services fulfillment request', { traceId });
    logInfo('Request Body', req.body);

    // Generate travelers XML
    const travelersXml = bookingTraveler
      .map((traveler) => {
        const prefix = traveler.TravelerType === 'INF' ? '' : traveler?.['common_v52_0:BookingTravelerName']?.Prefix;
        return `
          <air:SearchTraveler xmlns="http://www.travelport.com/schema/air_v51_0" Code="${traveler.TravelerType}" 
          Key="${traveler.Key}">
            <com:Name xmlns="http://www.travelport.com/schema/common_v51_0" 
            First="${traveler?.['common_v52_0:BookingTravelerName']?.First}" 
            Last="${traveler?.['common_v52_0:BookingTravelerName']?.Last}" 
            ${prefix ? `Prefix="${prefix}"` : ''} />
          </air:SearchTraveler>`;
      })
      .join('');

    // Get valid BookingTraveler keys for validation
    const validTravelerKeys = bookingTraveler.map(traveler => traveler.Key);
    if (!validTravelerKeys.length) {
      logError('No valid BookingTraveler keys available', {});
      throw new Error('No valid BookingTraveler keys available');
    }

    // Generate optional services XML with BookingTravelerRef correction and free-text for XBAG
    const optionalServicesXML = (optionalServices?.['air:OptionalService'] || []).map((optionalService) => {
      if (optionalService?.ServiceStatus === 'Cancelled' || optionalService.TravelerType === 'INF') {
        return null;
      }

      // Check and fix BookingTravelerRef if invalid
      let bookingTravelerRef = optionalService?.['common_v52_0:ServiceData']?.BookingTravelerRef;
      if (!validTravelerKeys.includes(bookingTravelerRef)) {
        bookingTravelerRef = validTravelerKeys[0]; // Use first valid traveler key
        logInfo('Corrected invalid BookingTravelerRef', {
          originalRef: optionalService?.['common_v52_0:ServiceData']?.BookingTravelerRef,
          newRef: bookingTravelerRef,
          optionalServiceKey: optionalService.Key,
          serviceType: optionalService.Type
        });
      }

      const getPrice = (value) => (value ? value.replace('INR', '') : '0.00');
      let serviceData = optionalService?.['common_v52_0:ServiceData']?.Data || '';

      // Add free-text for XBAG SSR
      if (optionalService.SSRCode === 'AIRSVC') {
        serviceData = '212LB'; // Standardized format for XBAG SSR
        // Alternative formats to try if 212LB fails:
        // serviceData = '96KG BAGGAGE';
        // serviceData = 'EXTRA BAGGAGE 96KG';
        logInfo('Added free-text for XBAG SSR', {
          optionalServiceKey: optionalService.Key,
          serviceData
        });
        // Log full XBAG SSR structure for debugging
        logInfo('XBAG SSR Details', { optionalService });
        // Validate that free-text is not empty
        if (!serviceData) {
          logError('XBAG SSR requires non-empty free-text in ServiceData', { optionalServiceKey: optionalService.Key });
          throw new Error(`XBAG SSR requires non-empty free-text for OptionalService Key: ${optionalService.Key}`);
        }
      }

      if (optionalService.Type === 'PreReservedSeatAssignment' && !serviceData) {
        logError('Missing seat number in ServiceData for PreReservedSeatAssignment', { optionalServiceKey: optionalService.Key });
        throw new Error(`Missing seat number for OptionalService Key: ${optionalService.Key}`);
      }

      const travelerType = optionalService.TravelerType || 'ADT';
      const brandingInfo = optionalService?.['air:BrandingInfo'] || {};
      const brandingKey = brandingInfo.Key || 'default';
      const commercialName = brandingInfo.CommercialName || optionalService.Type;
      const titleType = brandingInfo?.['air:Title']?.Type || 'External';
      const titleLanguage = brandingInfo?.['air:Title']?.LanguageCode || 'EN';
      const titleText = brandingInfo?.['air:Title']?._ || commercialName;
      const airSegmentRef = brandingInfo?.['air:AirSegmentRef']?.Key || segment.Key;

      return `<air:OptionalService Type="${optionalService.Type}" TotalPrice="INR${getPrice(optionalService.TotalPrice)}" SupplierCode="${optionalService.SupplierCode}"
          CreateDate="${optionalService.CreateDate}" ServiceStatus="Offered" SequenceNumber="${optionalService.SequenceNumber}" ServiceSubCode="${optionalService.ServiceSubCode}" 
          SSRCode="${optionalService.SSRCode || 'AIRSVC'}" IssuanceReason="${optionalService.IssuanceReason}" Key="${optionalService.Key}" AssessIndicator="MileageOrCurrency"
          InclusiveOfTax="${optionalService.InclusiveOfTax}" InterlineSettlementAllowed="${optionalService.InterlineSettlementAllowed}"
          GeographySpecification="${optionalService.GeographySpecification}" Source="${optionalService.Source}" ViewableOnly="${optionalService.ViewableOnly}"
          ProviderCode="1G" Quantity="${optionalService.Quantity}" BasePrice="INR${getPrice(optionalService.BasePrice)}" ApproximateTotalPrice="INR${getPrice(optionalService.TotalPrice)}"
          ApproximateBasePrice="INR${getPrice(optionalService.BasePrice)}" Taxes="INR${getPrice(optionalService.Taxes)}" IsRepriceRequired="${optionalService.IsRepriceRequired}">
          <com:ServiceData BookingTravelerRef="${bookingTravelerRef}" AirSegmentRef="${optionalService?.['common_v52_0:ServiceData']?.AirSegmentRef}"
            TravelerType="${travelerType}" Data="${serviceData}" />
          <com:ServiceInfo>
            <com:Description>${optionalService?.['common_v52_0:ServiceInfo']?.['common_v52_0:Description'] || optionalService.Type}</com:Description>
          </com:ServiceInfo>
          <com:Remark>${optionalService.SupplierCode} ${segment.FlightNumber} - INR${getPrice(optionalService.TotalPrice)} PER PASSENGER ${commercialName}</com:Remark>
          ${optionalService?.['air:TaxInfo'] ? `<air:TaxInfo Category="${optionalService['air:TaxInfo'].Category}" Amount="INR${getPrice(optionalService['air:TaxInfo'].Amount)}" Key="${optionalService['air:TaxInfo'].Key}" />` : ''}
          <air:EMD FulfillmentType="${optionalService?.['air:EMD']?.FulfillmentType}" AssociatedItem="${optionalService?.['air:EMD']?.AssociatedItem}" RefundReissueIndicator="${optionalService?.['air:EMD']?.RefundReissueIndicator}"
            Commissionable="${optionalService?.['air:EMD']?.Commissionable}" Booking="${optionalService?.['air:EMD']?.Booking}" FulfillmentTypeDescription="${optionalService?.['air:EMD']?.FulfillmentTypeDescription}" />
          <air:AdditionalInfo Category="S7" />
          <air:FeeApplication Code="${optionalService?.['air:FeeApplication']?.Code}">${optionalService?.['air:FeeApplication']?._}</air:FeeApplication>
          <air:BrandingInfo Key="${brandingKey}" CommercialName="${commercialName}">
            <air:Title Type="${titleType}" LanguageCode="${titleLanguage}">${titleText}</air:Title>
            <air:AirSegmentRef Key="${airSegmentRef}" />
          </air:BrandingInfo>
        </air:OptionalService>`;
    })
    .filter(Boolean)
    .join('\n');

    // Construct the SOAP request XML
    const ancillaryServicesReqXML = `<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/">
    <soapenv:Body>
      <univ:AirMerchandisingFulfillmentReq xmlns:air="http://www.travelport.com/schema/air_v51_0" 
      xmlns:com="http://www.travelport.com/schema/common_v51_0" 
      xmlns:univ="http://www.travelport.com/schema/universal_v51_0" TargetBranch="${UAPI_BRANCH_CODE}" TraceId="${traceId}">
      <com:BillingPointOfSaleInfo OriginApplication="UAPI"/>
      <air:HostReservation Carrier="${carrierCode}" CarrierLocatorCode="${carrierLocatorCode}" ProviderCode="1G" 
      ProviderLocatorCode="${providerLocatorCode}" UniversalLocatorCode="${universalLocatorCode}"/>
      <air:AirSolution xmlns="http://www.travelport.com/schema/air_v51_0">
        ${travelersXml}
        <air:AirSegment Key="${segment.Key}" Group="${segment.Group}" Carrier="${segment.Carrier}" CabinClass="${segment.CabinClass}" 
        FlightNumber="${segment.FlightNumber}" ProviderCode="1G" Origin="${segment.Origin}" Destination="${segment.Destination}" 
        DepartureTime="${segment.DepartureTime}" ArrivalTime="${segment.ArrivalTime}" ClassOfService="${segment.ClassOfService}" 
        ETicketability="${segment.ETicketability}" Equipment="${segment.Equipment}" Status="${segment.Status}" 
        ChangeOfPlane="${segment.ChangeOfPlane}" GuaranteedPaymentCarrier="${segment.GuaranteedPaymentCarrier}" 
        ProviderReservationInfoRef="${segment.ProviderReservationInfoRef}" TravelOrder="${segment.TravelOrder}" 
        ProviderSegmentOrder="${segment.ProviderSegmentOrder}" OptionalServicesIndicator="true">
        </air:AirSegment>
      </air:AirSolution>
      <air:OptionalServices>
        <air:OptionalServicesTotal CurrencyType="INR"/>
        ${optionalServicesXML}
      </air:OptionalServices>
      </univ:AirMerchandisingFulfillmentReq>
    </soapenv:Body>
    </soapenv:Envelope>`;

    logInfo('Generated SOAP Request', { xml: ancillaryServicesReqXML });

    // Make the API call to Travelport
    const response = await axios.post(UAPI_URL, ancillaryServicesReqXML, {
      headers: {
        'Content-Type': 'application/soap+xml;charset=UTF-8',
        SOAPAction: 'http://www.travelport.com/service/air_v51_0/AirMerchandisingFulfillmentReq',
        Authorization: `Basic ${Buffer.from(`${UAPI_USERNAME}:${UAPI_PASSWORD}`).toString('base64')}`,
      },
      responseType: 'text',
    });

    logInfo('Travelport API Response', { data: response.data });

    // Parse the XML response
    parser.parseString(response.data, (err, result) => {
      if (err) {
        logError('Failed to parse Travelport XML response', {
          error: err.message,
          response: response.data,
        });
        return res.status(500).json({
          error: 'Failed to parse XML response from Travelport',
          details: err.message,
        });
      }

      const body = result['SOAP:Envelope']['SOAP:Body'];
      if (!body) {
        logError('No SOAP body in response', { response: result });
        return res.status(500).json({ error: 'Invalid SOAP response: No body found' });
      }

      const fault = body['SOAP:Fault'];
      if (fault) {
        logError('Travelport API returned a fault', {
          faultCode: fault.faultcode,
          faultString: fault.faultstring,
          details: fault.detail,
        });
        // Suggest checking PNR status if error persists
        if (fault.faultstring.includes('please retrieve UR/PNR')) {
          logInfo('Recommendation: Verify UR/PNR status with Travelport API using AirRetrieveDocumentReq', {
            universalLocatorCode,
            providerLocatorCode,
            carrierLocatorCode,
            suggestedAction: 'Use the AirRetrieveDocumentReq endpoint to check the PNR status. Example SOAP request:\n' +
              '<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/">\n' +
              '  <soapenv:Body>\n' +
              '    <univ:AirRetrieveDocumentReq xmlns:univ="http://www.travelport.com/schema/universal_v51_0"\n' +
              '      xmlns:com="http://www.travelport.com/schema/common_v51_0"\n' +
              `      TargetBranch="${UAPI_BRANCH_CODE}" TraceId="${traceId}">\n` +
              '      <com:BillingPointOfSaleInfo OriginApplication="UAPI"/>\n' +
              `      <com:UniversalRecordLocatorCode>${universalLocatorCode}</com:UniversalRecordLocatorCode>\n` +
              `      <com:ProviderLocatorCode>${providerLocatorCode}</com:ProviderLocatorCode>\n` +
              '    </univ:AirRetrieveDocumentReq>\n' +
              '  </soapenv:Body>\n' +
              '</soapenv:Envelope>',
            note: 'Ensure the PNR is in a confirmed state and supports ancillary services.'
          });
        }
        return res.status(400).json({ error: fault.faultstring, details: fault.detail });
      }

      const AirMerchandisingFulfillmentRsp = body['universal:AirMerchandisingFulfillmentRsp'];
      if (!AirMerchandisingFulfillmentRsp) {
        logError('No AirMerchandisingFulfillmentRsp Data in response', { body });
        return res.status(500).json({
          error: 'No AirMerchandisingFulfillmentRsp data returned from Travelport',
        });
      }

      const warnings = AirMerchandisingFulfillmentRsp['common_v51_0:ResponseMessage'];
      if (warnings) {
        logInfo('API Response Warnings', { warnings });
      }

      logInfo('Parsed JSON Response', AirMerchandisingFulfillmentRsp);

      res.status(200).json({
        AirMerchandisingFulfillmentRsp,
      });
    });
  } catch (error) {
    const status = error.response?.status || 500;
    const errorData = error.response?.data || error.message;
    logError('Ancillary services fulfillment failed', {
      status,
      error: errorData,
      stack: error.stack,
    });
    res.status(status).json({ error: 'Ancillary services fulfillment failed', details: errorData });
  }
});
app.post('/api/universal-record-retrieve', async (req, res) => {
  try {
    const { providerLocatorCode, traceId } = req.body;

    // Input validation with detailed logging
    if (!providerLocatorCode || !traceId) {
      const missingFields = [];
      if (!providerLocatorCode) missingFields.push('providerLocatorCode');
      if (!traceId) missingFields.push('traceId');
      logError('Missing required fields in request body', { missingFields });
      return res
        .status(300)
        .json({ error: 'Missing required fields', details: missingFields });
    }

    logInfo('Received Universal Record Retrieve request', { traceId });

    const universalRecordRetrieveReqXML = `
      <soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/" 
                     xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" 
                     xmlns:xsd="http://www.w3.org/2001/XMLSchema">
        <soap:Body>
          <univ:UniversalRecordRetrieveReq xmlns:univ="http://www.travelport.com/schema/universal_v52_0" 
                                           AuthorizedBy="MNM" 
                                           TargetBranch="${UAPI_BRANCH_CODE}" 
                                           TraceId="${traceId}">
            <com:BillingPointOfSaleInfo xmlns:com="http://www.travelport.com/schema/common_v52_0" OriginApplication="UAPI"/>
            <univ:ProviderReservationInfo ProviderLocatorCode="${providerLocatorCode}" ProviderCode="1G"/>
          </univ:UniversalRecordRetrieveReq>
        </soap:Body>
      </soap:Envelope>`;

    const response = await axios.post(Endpoint, universalRecordRetrieveReqXML, {
      headers: {
        'Content-Type': 'text/xml;charset=UTF-8',
        SOAPAction:
          'http://www.travelport.com/service/universal_v52_0/UniversalRecordRetrieveReq',
        Authorization: `Basic ${Buffer.from(
          `${UAPI_USERNAME}:${UAPI_PASSWORD}`,
        ).toString('base64')}`,
      },
      responseType: 'text',
    });

    // Parse XML response
    parser.parseString(response.data, (err, result) => {
      if (err) {
        logError('Failed to parse XML response', { error: err.message });
        return res
          .status(500)
          .json({
            error: 'Failed to parse Travelport XML response',
            details: err.message,
          });
      }

      const body = result['SOAP:Envelope']?.['SOAP:Body'];
      if (!body) {
        logError('No SOAP Body found in response', { raw: result });
        return res.status(500).json({ error: 'Missing SOAP Body in response' });
      }

      const fault = body['SOAP:Fault'];
      if (fault) {
        logError('SOAP Fault received', {
          faultCode: fault.faultcode?.[0],
          faultString: fault.faultstring?.[0],
          detail: fault.detail,
        });
        return res.status(400).json({
          error: fault.faultstring?.[0] || 'SOAP Fault',
          details: fault.detail || 'No detail provided',
        });
      }

      const recordResponse = body['universal:UniversalRecordRetrieveRsp'];
      if (!recordResponse) {
        logError('No UniversalRecordRetrieveRsp found in response', { body });
        return res
          .status(500)
          .json({ error: 'No Universal Record data returned' });
      }

      res.status(200).json({ universalRecord: recordResponse });
    });
  } catch (error) {
    const status = error.response?.status || 500;
    const errorData = error.response?.data || error.message;
    logError('Universal Record Retrieve failed', {
      status,
      error: errorData,
      stack: error.stack,
    });
    res
      .status(status)
      .json({ error: 'Universal Record Retrieve failed', details: errorData });
  }
});
app.post('/api/air-ticketing', async (req, res) => {
  try {
    const { locatorCode, traceId, returnInfoOnFail = true, bulkTicket = false } = req.body;

    // Input validation (matching universal record)
    if (!locatorCode || !traceId) {
      const missingFields = [];
      if (!locatorCode) missingFields.push('locatorCode');
      if (!traceId) missingFields.push('traceId');
      logError('Missing required fields in request body', { missingFields });
      return res.status(400).json({ error: 'Missing required fields', details: missingFields });
    }

    logInfo('Received Air Ticketing request', {
      locatorCode,
      traceId,
      returnInfoOnFail,
      bulkTicket,
    });

    // Build SOAP request (matching universal record structure)
    const airTicketingReqXML = `
      <soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/" 
                     xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" 
                     xmlns:xsd="http://www.w3.org/2001/XMLSchema">
        <soap:Body>
          <air:AirTicketingReq xmlns:air="http://www.travelport.com/schema/air_v52_0" 
                               TargetBranch="${UAPI_BRANCH_CODE}" 
                               TraceId="${traceId}" 
                               AuthorizedBy="MNM" 
                               ReturnInfoOnFail="true" 
                               BulkTicket="false">
            <com:BillingPointOfSaleInfo xmlns:com="http://www.travelport.com/schema/common_v52_0" OriginApplication="UAPI"/>
            <air:AirReservationLocatorCode>${locatorCode}</air:AirReservationLocatorCode>
          </air:AirTicketingReq>
        </soap:Body>
      </soap:Envelope>`;

    logInfo('AirTicketingReq XML', { airTicketingReqXML });

    // Send SOAP request to Travelport
    const response = await axios.post(UAPI_URL, airTicketingReqXML, {
      headers: {
        'Content-Type': 'application/soap+xml;charset=UTF-8',
        'SOAPAction': 'http://www.travelport.com/service/air_v52_0/AirTicketingReq',
        'Authorization': `Basic ${Buffer.from(`${UAPI_USERNAME}:${UAPI_PASSWORD}`).toString('base64')}`,
        'Connection': 'Keep-Alive',
        'Accept-Encoding': 'gzip',
      },
      responseType: 'text',
    });

    logInfo('AirTicketingRsp Raw Response', { response: response.data });

    // Parse SOAP response
    parser.parseString(response.data, (err, result) => {
      if (err) {
        logError('Failed to parse XML response', { error: err.message });
        return res
          .status(500)
          .json({
            error: 'Failed to parse Travelport XML response',
            details: err.message,
          });
      }

      // Access SOAP:Envelope and SOAP:Body
      const envelope = result['SOAP:Envelope'] || result['soap:Envelope'];
      if (!envelope) {
        logError('No SOAP Envelope found in response', { raw: result });
        return res.status(500).json({ error: 'Missing SOAP Envelope in response', details: result });
      }

      const body = envelope['SOAP:Body'];
      if (!body) {
        logError('No SOAP Body found in response', { raw: result });
        return res.status(500).json({ error: 'Missing SOAP Body in response', details: result });
      }

      const fault = body['SOAP:Fault'];
      if (fault) {
        logError('SOAP Fault received', {
          faultCode: fault.faultcode?.[0],
          faultString: fault.faultstring?.[0],
          detail: fault.detail,
        });
        return res.status(400).json({
          error: fault.faultstring?.[0] || 'SOAP Fault',
          details: fault.detail || 'No detail provided',
        });
      }

      const airTicketingRsp = body['air:AirTicketingRsp'];
      if (!airTicketingRsp) {
        logError('No AirTicketingRsp data returned', { body });
        return res
          .status(400)
          .json({ error: 'No ticketing data returned', details: body });
      }

      // Construct response (raw air:AirTicketingRsp, matching universal record)
      const responseData = {
        locatorCode,
        traceId,
        airTicketing: airTicketingRsp, // Return raw air:AirTicketingRsp
      };

      logInfo('AirTicketing Response Processed', { responseData });
      res.status(200).json(responseData);
    });
  } catch (error) {
    const status = error.response?.status || 500;
    const errorData = error.response?.data || error.message;
    logError('Air Ticketing failed', {
      status,
      error: errorData,
      stack: error.stack,
    });
    res
      .status(status)
      .json({ error: 'Air Ticketing failed', details: errorData });
  }
});
app.post('/api/emd-issuance', async (req, res) => {
  try {
    const {
      UniversalRecordLocatorCode,
      ProviderLocatorCode,
      TicketNumber,
      SupplierCode,
      AirSegmentRefKey,
      TraceId = `EMD${Date.now()}_TRIP`,
      AuthorizedBy = 'MNM',
      ShowDetails = true,
      TargetBranch = 'P7238777',
      SelectionModifiers,
      BillingPointOfSaleInfo,
      IssuanceModifiers,
    } = req.body;

    // Input validation
    const missingFields = [];
    if (!UniversalRecordLocatorCode) missingFields.push('UniversalRecordLocatorCode');
    if (!ProviderLocatorCode) missingFields.push('ProviderLocatorCode');
    if (!TicketNumber) missingFields.push('TicketNumber');
    if (!SupplierCode) missingFields.push('SupplierCode');
    if (!AirSegmentRefKey) missingFields.push('AirSegmentRefKey');
    if (!SelectionModifiers?.RFIC) missingFields.push('SelectionModifiers.RFIC');
    if (!BillingPointOfSaleInfo?.OriginApplication) missingFields.push('BillingPointOfSaleInfo.OriginApplication');
    if (!IssuanceModifiers?.FormOfPayment?.Type) missingFields.push('IssuanceModifiers.FormOfPayment.Type');

    if (missingFields.length > 0) {
      logError('Missing required fields in EMD issuance request', { missingFields });
      return res.status(400).json({ error: 'Missing required fields', details: missingFields });
    }

    // Validate AirSegmentRefKey format (base64-like string)
    if (!/^[A-Za-z0-9+/=]{20,}$/.test(AirSegmentRefKey)) {
      logError('Invalid AirSegmentRefKey format', { AirSegmentRefKey });
      return res.status(400).json({ error: 'Invalid AirSegmentRefKey format' });
    }

    logInfo('Received EMD Issuance request', {
      UniversalRecordLocatorCode,
      ProviderLocatorCode,
      TicketNumber,
      SupplierCode,
      AirSegmentRefKey,
      TraceId,
      AuthorizedBy,
      ShowDetails,
      TargetBranch,
      RFIC: SelectionModifiers.RFIC,
      BillingPointOfSaleInfo,
      IssuanceModifiers,
    });

    // Build SOAP request
    const emdIssuanceReqXML = `
      <soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/" 
                     xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" 
                     xmlns:xsd="http://www.w3.org/2001/XMLSchema">
        <soap:Body>
          <air:EMDIssuanceReq xmlns:air="http://www.travelport.com/schema/air_v51_0" 
                              xmlns:com="http://www.travelport.com/schema/common_v51_0"
                              AuthorizedBy="${AuthorizedBy}" 
                              ShowDetails="${ShowDetails}" 
                              TargetBranch="${TargetBranch}" 
                              TraceId="${TraceId}"
                              UniversalRecordLocatorCode="${UniversalRecordLocatorCode}">
            <com:BillingPointOfSaleInfo OriginApplication="${BillingPointOfSaleInfo.OriginApplication}"/>
            <com:ProviderReservationDetail ProviderCode="1G" ProviderLocatorCode="${ProviderLocatorCode}"/>
            <com:TicketNumber>${TicketNumber}</com:TicketNumber>
            <air:IssuanceModifiers>
              <com:FormOfPayment Type="${IssuanceModifiers.FormOfPayment.Type}"/>
            </air:IssuanceModifiers>
            <air:SelectionModifiers SupplierCode="${SupplierCode}" RFIC="${SelectionModifiers.RFIC}">
              <air:AirSegmentRef Key="${AirSegmentRefKey}"/>
            </air:SelectionModifiers>
          </air:EMDIssuanceReq>
        </soap:Body>
      </soap:Envelope>`;

    logInfo('EMDIssuanceReq XML', { emdIssuanceReqXML });

    // Send SOAP request to Travelport
    const response = await axios.post(UAPI_URL, emdIssuanceReqXML, {
      headers: {
        'Content-Type': 'application/soap+xml;charset=UTF-8',
        'SOAPAction': 'http://www.travelport.com/service/air_v51_0/EMDIssuanceReq',
        'Authorization': `Basic ${Buffer.from(`${UAPI_USERNAME}:${UAPI_PASSWORD}`).toString('base64')}`,
        'Connection': 'Keep-Alive',
        'Accept-Encoding': 'gzip',
      },
      responseType: 'text',
    });

    logInfo('EMDIssuanceRsp Raw Response', { response: response.data });

    // Parse SOAP response
    parser.parseString(response.data, (err, result) => {
      if (err) {
        logError('Failed to parse XML response', { error: err.message, response: response.data });
        return res.status(500).json({
          error: 'Failed to parse Travelport XML response',
          details: err.message,
        });
      }

      // Access SOAP:Envelope and SOAP:Body
      const envelope = result['SOAP:Envelope'] || result['soap:Envelope'];
      if (!envelope) {
        logError('No SOAP Envelope found in response', { result });
        return res.status(500).json({ error: 'Missing SOAP Envelope in response', details: result });
      }

      const body = envelope['SOAP:Body'];
      if (!body) {
        logError('No SOAP Body found in response', { envelope });
        return res.status(500).json({ error: 'Missing SOAP Body in response', details: envelope });
      }

      const fault = body['SOAP:Fault'];
      if (fault) {
        logError('SOAP Fault received', {
          faultCode: fault.faultcode?.[0],
          faultString: fault.faultstring?.[0],
          detail: fault.detail,
        });
        return res.status(400).json({
          error: fault.faultstring?.[0] || 'SOAP Fault',
          details: fault.detail || 'No detail provided',
        });
      }

      const emdIssuanceRsp = body['air:EMDIssuanceRsp'];
      if (!emdIssuanceRsp) {
        logError('No EMDIssuanceRsp data returned', { body });
        return res.status(400).json({ error: 'No EMD issuance data returned', details: body });
      }

      // Construct response
      const responseData = {
        locatorCode: UniversalRecordLocatorCode,
        traceId: TraceId,
        airEMDIssuance: emdIssuanceRsp,
      };

      logInfo('EMDIssuance Response Processed', {
        responseData,
        emdNumber: emdIssuanceRsp?.['air:EMDInfo']?.['air:ElectronicMiscDocument']?.Number,
        serviceType: SelectionModifiers.RFIC === 'C' ? 'Baggage' : SelectionModifiers.RFIC === 'A' ? 'Seats' : 'Unknown',
      });
      res.status(200).json(responseData);
    });
  } catch (error) {
    const status = error.response?.status || 500;
    const errorData = error.response?.data || error.message;
    logError('EMD Issuance failed', {
      status,
      error: errorData,
      stack: error.stack,
      requestBody: req.body,
    });
    res.status(status).json({ error: 'EMD Issuance failed', details: errorData });
  }
});

app.post('/api/cancel-ticket', async (req, res) => {
  try {
    const { AirReservationLocatorCode } = req.body;

    // Input validation
    if (!AirReservationLocatorCode) {
      logError('Missing required field in request body', { missingField: 'AirReservationLocatorCode' });
      return res.status(400).json({ error: 'Missing required field', details: 'AirReservationLocatorCode is required' });
    }

    logInfo('Received Air Cancellation request', { AirReservationLocatorCode });

    // Generate a unique TraceId (similar to air ticketing)
    const traceId = `TID-${Math.random().toString(36).substr(2, 9)}-${Date.now()}`;

    // Build SOAP request for AirCancelReq (based on the provided XML structure)
    const airCancelReqXML = `
      <soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/" 
                     xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" 
                     xmlns:xsd="http://www.w3.org/2001/XMLSchema">
        <soap:Body>
          <universal:AirCancelReq Version="1" TraceId="${traceId}" TargetBranch="${UAPI_BRANCH_CODE}" 
                                  xmlns:universal="http://www.travelport.com/schema/universal_v52_0">
            <com:BillingPointOfSaleInfo OriginApplication="UAPI" xmlns:com="http://www.travelport.com/schema/common_v52_0" />
            <air:AirReservationLocatorCode xmlns:air="http://www.travelport.com/schema/air_v52_0">${AirReservationLocatorCode}</air:AirReservationLocatorCode>
          </universal:AirCancelReq>
        </soap:Body>
      </soap:Envelope>`;

    logInfo('AirCancelReq XML', { airCancelReqXML });

    // Send SOAP request to Travelport
    const response = await axios.post(UAPI_URL, airCancelReqXML, {
      headers: {
        'Content-Type': 'application/soap+xml;charset=UTF-8',
        'SOAPAction': 'http://www.travelport.com/service/universal_v52_0/AirCancelReq',
        'Authorization': `Basic ${Buffer.from(`${UAPI_USERNAME}:${UAPI_PASSWORD}`).toString('base64')}`,
        'Connection': 'Keep-Alive',
        'Accept-Encoding': 'gzip',
      },
      responseType: 'text',
    });

    logInfo('AirCancelRsp Raw Response', { response: response.data });

    // Parse SOAP response
    parser.parseString(response.data, (err, result) => {
      if (err) {
        logError('Failed to parse XML response', { error: err.message });
        return res
          .status(500)
          .json({
            error: 'Failed to parse Travelport XML response',
            details: err.message,
          });
      }

      // Access SOAP:Envelope and SOAP:Body
      const envelope = result['SOAP:Envelope'] || result['soap:Envelope'];
      if (!envelope) {
        logError('No SOAP Envelope found in response', { raw: result });
        return res.status(500).json({ error: 'Missing SOAP Envelope in response', details: result });
      }

      const body = envelope['SOAP:Body'];
      if (!body) {
        logError('No SOAP Body found in response', { raw: result });
        return res.status(500).json({ error: 'Missing SOAP Body in response', details: result });
      }

      const fault = body['SOAP:Fault'];
      if (fault) {
        logError('SOAP Fault received', {
          faultCode: fault.faultcode?.[0],
          faultString: fault.faultstring?.[0],
          detail: fault.detail,
        });
        return res.status(400).json({
          error: fault.faultstring?.[0] || 'SOAP Fault',
          details: fault.detail || 'No detail provided',
        });
      }

      const airCancelRsp = body['universal:AirCancelRsp'];
      if (!airCancelRsp) {
        logError('No AirCancelRsp data returned', { body });
        return res
          .status(400)
          .json({ error: 'No cancellation data returned', details: body });
      }

      // Construct response (raw universal:AirCancelRsp)
      const responseData = {
        AirReservationLocatorCode,
        traceId,
        airCancel: airCancelRsp, // Return raw universal:AirCancelRsp
      };

      logInfo('AirCancel Response Processed', { responseData });
      res.status(200).json(responseData);
    });
  } catch (error) {
    const status = error.response?.status || 500;
    const errorData = error.response?.data || error.message;
    logError('Air Cancellation failed', {
      status,
      error: errorData,
      stack: error.stack,
    });
    res
      .status(status)
      .json({ error: 'Air Cancellation failed', details: errorData });
  }
});
app.listen(1125, () => {
  console.log('Server running on port 1125');
});

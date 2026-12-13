// Downloads the data the main screens need, so they work later without internet
// even if the user never opened them while connected.
import { api } from '../api/client'
import { resolveDefaultLocation } from '../utils/location'
import { isOnline, offlineEnabled } from './offline'

let running = null
let again = false

// A few at a time: the backend may be a small or sleeping server.
async function inBatches(calls, size = 3) {
  const results = []
  for (let i = 0; i < calls.length; i += size) {
    results.push(...await Promise.allSettled(calls.slice(i, i + size).map((call) => call())))
  }
  return results
}

async function download() {
  const role = localStorage.getItem('cropretain_role')
  let user = null
  try { user = JSON.parse(localStorage.getItem('cropretain_user')) } catch (e) {}

  const calls = [api.getCrops, api.getMarkets, api.getDataSourceStatus, api.getMlStatus, () => api.getListings({}), () => api.getLots({})]
  if (user && role === 'farmer') {
    calls.push(api.myListings, api.myLots, api.myTransactions, api.myNotifications, api.myOffers, api.myPayments,
      api.myStorageBookings, api.myTransportRequests, api.reputationMethodology,
      api.reputationTransporters, api.reputationBuyers, api.getFarmerWeather, () => api.getStorageFacilities({}))
  } else if (user && role === 'buyer') {
    calls.push(api.myOffers, api.myDemands, api.myTransactions, api.myPayments, api.myVerification, api.offersAwaitingMe, api.myBuyerNotifications,
      () => api.reputationBuyer(user.id), api.myReputationEvidence, api.myReputationDisputes)
  } else if (user && role === 'transporter') {
    calls.push(api.transporterAvailableRequests, api.transporterMyRequests, api.transporterProfile,
      () => api.reputationTransporter(user.id), api.myReputationEvidence, api.myReputationDisputes)
  }
  await inBatches(calls)

  if (user && role !== 'transporter') {
    const location = resolveDefaultLocation(user)
    const crops = await api.getCrops().catch(() => [])
    await inBatches(crops.map((crop) => () => api.compareMarkets(typeof crop === 'string' ? crop : crop.name, 1000, location)))
  }
  if (user && role === 'farmer') {
    const lots = await api.myLots().catch(() => [])
    await inBatches(lots.slice(0, 5).flatMap((lot) => [
      () => api.compareMarkets(lot.crop, lot.quantity_kg, lot.location),
      () => api.getMlCompare(lot.crop, lot.quantity_kg, lot.location),
      () => api.getDemands({ crop: lot.crop }),
    ]))
  }
  if (user && role !== 'transporter') {
    // Price forecast screen: its default crop plus the farmer's own crops.
    const market = resolveDefaultLocation(user)
    const lots = role === 'farmer' ? await api.myLots().catch(() => []) : []
    const crops = [...new Set(['Tomato', ...lots.slice(0, 5).map((lot) => lot.crop)])]
    await inBatches([api.getMlAnalysis, ...crops.flatMap((crop) => [
      () => api.getForecast(crop, market, false),
      () => api.getMlForecast(crop, market),
      () => api.getForecastAvailability(crop, market),
      () => api.getPastPrices(crop, market, 365, 'auto'),
    ])])
  }
  window.dispatchEvent(new Event('cropretain:synced'))
}

export function syncNow() {
  if (!offlineEnabled || !isOnline()) return Promise.resolve()
  if (running) {
    again = true
    return running
  }
  running = download().finally(() => {
    running = null
    if (again) {
      again = false
      syncNow()
    }
  })
  return running
}

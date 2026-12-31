import React from 'react';
import { Users, User, Plane, MapPin, Heart, MessageCircle } from 'lucide-react';
import { formatDate } from '../utils/formatters';

const FlightMatchingSection = ({
  authUser,
  flightMatchingOptIn, handleFlightMatchingToggle,
  fellowPassengers, favoritePassengers,
  showFellowPassengers, setShowFellowPassengers,
  toggleFavoritePassenger, openChat,
}) => {
  return (
    <>
      {/* Flight Matching Opt-in Banner */}
      {authUser && (
        <div className="strip">
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '12px',
              flex: 1,
              position: 'relative',
              cursor: flightMatchingOptIn && fellowPassengers.length > 0 ? 'pointer' : 'default'
            }}
            onMouseEnter={() => {
              if (flightMatchingOptIn && fellowPassengers.length > 0) {
                setShowFellowPassengers(true);
              }
            }}
            onMouseLeave={() => {
              setShowFellowPassengers(false);
            }}
          >
            <Users size={20} color={flightMatchingOptIn ? '#78edc2' : '#7d8a95'} />
            <span style={{ fontSize: '14px', color: '#e8eef2', fontWeight: '500' }}>
              {flightMatchingOptIn ? `👥 Finding Fellow Passengers ${fellowPassengers.length > 0 ? `(${fellowPassengers.length} shared flights found)` : ''}` : 'Fellow Passenger Finder'}
            </span>
            {!flightMatchingOptIn && (
              <span style={{ fontSize: '12px', color: '#aab6c0' }}>
                — See who else was on your flights
              </span>
            )}

            {/* Fellow Passengers Popup */}
            {showFellowPassengers && fellowPassengers.length > 0 && (
              <div
                onMouseEnter={() => setShowFellowPassengers(true)}
                onMouseLeave={() => setShowFellowPassengers(false)}
                style={{
                  position: 'absolute',
                  top: '100%',
                  left: 0,
                  marginTop: 0,
                  background: 'var(--surface)',
                  border: '1px solid var(--border)',
                  borderRadius: '12px',
                  boxShadow: '0 4px 12px rgba(0,0,0,0.1)',
                  padding: '16px',
                  zIndex: 1000,
                  minWidth: '340px',
                  maxWidth: '420px',
                  maxHeight: '450px',
                  overflowY: 'auto'
                }}
              >
                <div style={{
                  fontSize: '13px',
                  fontWeight: '600',
                  color: '#e8eef2',
                  marginBottom: '12px',
                  borderBottom: '1px solid var(--border)',
                  paddingBottom: '8px'
                }}>
                  Fellow Passengers
                </div>
                {/* Sort: favorites first */}
                {[...fellowPassengers].filter(p => String(p.uid) !== String(authUser?.uid)).sort((a, b) => {
                  const aFav = favoritePassengers.includes(a.uid) ? 0 : 1;
                  const bFav = favoritePassengers.includes(b.uid) ? 0 : 1;
                  return aFav - bFav;
                }).map((passenger, idx) => {
                  const isFav = favoritePassengers.includes(passenger.uid);
                  return (
                    <div key={`${passenger.uid}-${passenger.flightNumber}-${idx}`} style={{
                      padding: '12px',
                      background: isFav ? 'hsla(0, 80%, 60%, 0.12)' : '#10141a',
                      borderRadius: '8px',
                      marginBottom: '8px',
                      border: isFav ? '1px solid hsla(0, 75%, 55%, 0.35)' : '1px solid #232a33'
                    }}>
                      <div style={{
                        fontSize: '14px',
                        fontWeight: '600',
                        color: '#e8eef2',
                        marginBottom: '6px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between'
                      }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                          <User size={16} color="#78edc2" />
                          {passenger.nickname || 'Anonymous Traveler'}
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                          <Heart
                            size={16}
                            fill={isFav ? '#f15f5f' : 'none'}
                            color={isFav ? '#f15f5f' : '#7d8a95'}
                            style={{ cursor: 'pointer', transition: 'all 0.2s' }}
                            title={isFav ? 'Remove from favorites' : 'Add to favorites'}
                            onClick={(e) => { e.stopPropagation(); toggleFavoritePassenger(passenger.uid); }}
                          />
                          <MessageCircle
                            size={16}
                            color="#5adcf6"
                            style={{ cursor: 'pointer' }}
                            title={`Chat with ${passenger.nickname || 'this passenger'}`}
                            onClick={(e) => { e.stopPropagation(); openChat(passenger); }}
                          />
                        </div>
                      </div>
                      <div style={{
                        fontSize: '12px',
                        color: '#aab6c0',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '4px'
                      }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                          <Plane size={12} />
                          <span style={{ fontWeight: '600' }}>{passenger.flightNumber}</span>
                          {passenger.airline && <span>({passenger.airline})</span>}
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                          <MapPin size={12} />
                          <span>{passenger.origin} → {passenger.destination}</span>
                        </div>
                        <div style={{ fontSize: '11px', color: '#7d8a95' }}>
                          {formatDate(passenger.date)}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <label style={{
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
            cursor: 'pointer',
            padding: '6px 12px',
            background: flightMatchingOptIn ? 'var(--surface)' : '#10141a',
            borderRadius: '8px',
            border: flightMatchingOptIn ? '1px solid #35e4a4' : '1px solid #232a33',
            fontSize: '13px',
            fontWeight: '600',
            color: flightMatchingOptIn ? '#81e4c0' : '#e8eef2'
          }}>
            <input
              type="checkbox" data-finder-switch
              checked={flightMatchingOptIn}
              onChange={(e) => handleFlightMatchingToggle(e.target.checked)}
              style={{
                width: '16px',
                height: '16px',
                cursor: 'pointer',
                accentColor: '#78edc2'
              }}
            />
            {flightMatchingOptIn ? 'Opted In' : 'Opt In'}
          </label>
        </div>
      )}
    </>
  );
};

export default FlightMatchingSection;

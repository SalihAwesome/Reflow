#pragma once

#include <tuple>
#include <vector>

#include "band_protocol.h"

namespace reflow_band {

constexpr uint64_t eventRetentionMs = event_buffer_hours * 60ULL * 60 * 1000;

struct EventKey {
    uint64_t utcMs;
    uint64_t sequence;

    bool operator<(const EventKey& other) const {
        return std::tie(utcMs, sequence) < std::tie(other.utcMs, other.sequence);
    }
};

class EventFiles {
public:
    virtual ~EventFiles() = default;
    virtual bool restore(std::vector<EventKey>& keys) = 0;
    virtual bool save(EventKey key, const Event& event) = 0;
    virtual bool read(EventKey key, Event& event) = 0;
    virtual bool erase(EventKey key) = 0;
};

class EventBacklog {
public:
    explicit EventBacklog(EventFiles& files) : files_(files) {}
    bool restore();
    bool append(uint64_t utcMs, const Event& event);
    bool expire(uint64_t utcNow);
    bool peek(uint64_t utcNow, Event& event);
    bool acknowledge();

private:
    static constexpr std::size_t capacity = 512;
    EventFiles& files_;
    std::vector<EventKey> keys_;
    uint64_t nextSequence_ = 0;
};

}

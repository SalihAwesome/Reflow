#include "band_event_backlog.h"

#include <algorithm>

namespace reflow_band {

bool EventBacklog::restore() {
    keys_.clear();
    if (!files_.restore(keys_)) return false;
    std::sort(keys_.begin(), keys_.end());
    for (const auto& key : keys_) nextSequence_ = std::max(nextSequence_, key.sequence + 1);
    while (keys_.size() > capacity) {
        if (!acknowledge()) return false;
    }
    return true;
}

bool EventBacklog::append(uint64_t utcMs, const Event& event) {
    if (keys_.size() > capacity && !acknowledge()) return false;
    const EventKey key{utcMs, nextSequence_};
    if (!files_.save(key, event)) return false;
    ++nextSequence_;
    keys_.insert(std::upper_bound(keys_.begin(), keys_.end(), key), key);
    // Commit the new record first so a failed append cannot sacrifice the existing queue.
    if (keys_.size() > capacity) acknowledge();
    return true;
}

bool EventBacklog::expire(uint64_t utcNow) {
    while (!keys_.empty() && utcNow >= keys_.front().utcMs &&
           utcNow - keys_.front().utcMs >= eventRetentionMs) {
        if (!acknowledge()) return false;
    }
    return true;
}

bool EventBacklog::peek(uint64_t utcNow, Event& event) {
    return expire(utcNow) && !keys_.empty() && files_.read(keys_.front(), event);
}

bool EventBacklog::acknowledge() {
    if (keys_.empty() || !files_.erase(keys_.front())) return false;
    keys_.erase(keys_.begin());
    return true;
}

}

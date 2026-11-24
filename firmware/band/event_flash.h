#pragma once

#include "band_event_backlog.h"

namespace band_firmware {

class FlashEventFiles final : public reflow_band::EventFiles {
public:
    bool restore(std::vector<reflow_band::EventKey>& keys) override;
    bool save(reflow_band::EventKey key, const reflow_band::Event& event) override;
    bool read(reflow_band::EventKey key, reflow_band::Event& event) override;
    bool erase(reflow_band::EventKey key) override;
};

}
